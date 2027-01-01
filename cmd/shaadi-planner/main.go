package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/commerce"
	"github.com/ajz007/shaadi-planner-pro/internal/demo"
	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/ajz007/shaadi-planner-pro/internal/workbook"
	"github.com/ajz007/shaadi-planner-pro/internal/workspace"
)

func main() {
	if len(os.Args) > 1 {
		if os.Args[1] == "grant-professional-credits" {
			grantProfessionalCredits()
			return
		}
		if os.Args[1] == "grant-family-pass" {
			grantFamilyPass()
			return
		}
		if len(os.Args) != 2 || os.Args[1] != "migrate-workspace" {
			log.Fatal("Usage: go run ./cmd/shaadi-planner [migrate-workspace]")
		}
		connection := os.Getenv("SHAADI_DATABASE_URL")
		if connection == "" {
			log.Fatal("Set SHAADI_DATABASE_URL to the workspace database.")
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		err := workspace.Migrate(ctx, connection)
		if err != nil {
			log.Fatalf("Workspace migration failed: %T", err)
		}

		log.Print("Workspace database is up to date.")
		return
	}
	address, publicOrigin, err := serverSettings(os.Getenv("PORT"), os.Getenv("SHAADI_WORKSPACE_ORIGIN"))
	if err != nil {
		log.Fatal(err)
	}
	if publicOrigin != "" {
		if _, err := os.Stat("web/dist/index.html"); err != nil {
			log.Fatal("Build the frontend before starting the hosted planner.")
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	app, err := workspace.Configure(ctx, publicOrigin)
	cancel()
	if err != nil {
		log.Fatalf("Shared workspace configuration failed: %v", err)
	}
	ctx, cancel = context.WithTimeout(context.Background(), 45*time.Second)
	shop, err := commerce.Configure(ctx, publicOrigin)
	cancel()
	if err != nil {
		log.Fatalf("Excel Kit configuration failed: %v", err)
	}
	maintenance, stop := context.WithCancel(context.Background())
	defer stop()
	if app != nil {
		defer app.Close()
		go app.MaintainImportPreviews(maintenance)
	}
	if shop != nil {
		defer shop.Close()
		go shop.SendReceipts(maintenance)
		app.OfferPlannerKit(shop.PlannerKitLink)
		app.StartProfessionalPilotNotifications(maintenance, shop.SendProfessionalPilotNotification)
	} else {
		app.StartProfessionalPilotNotifications(maintenance, nil)
	}
	if os.Getenv("SHAADI_INVITATION_REMINDERS") == "1" {
		if app == nil || shop == nil {
			// An optional email must not keep the site from starting.
			log.Print("Invitation reminders are off: they need the shared workspace and the shop's email settings.")
		} else {
			app.StartReminders(maintenance, shop.SendReminder)
		}
	}
	if os.Getenv("SHAADI_WHATSAPP_RSVP") == "1" {
		// Optional too: a missing setting leaves it off and says which one.
		if app == nil {
			log.Print("WhatsApp RSVPs are off: they need the shared workspace.")
		} else if err := app.StartWhatsApp(maintenance); err != nil {
			log.Printf("WhatsApp RSVPs are off: %v", err)
		}
	}
	mux := routes(http.Dir("web/dist"), publicOrigin == "")
	mux.HandleFunc("GET /api/storefront-analytics", storefrontAnalytics(os.Getenv("GA4_MEASUREMENT_ID")))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := httpx.LocalOnly(http.Handler(mux))
	if publicOrigin != "" {
		handler = httpx.HostedOnly(publicOrigin, mux)
	}
	app.Register(mux)
	shop.Register(mux)
	app.RegisterAdmin(mux, shop)
	app.RegisterFamilyPass(mux, shop.FamilyPassStatus, shop.CreateFamilyPassOrder)
	app.RegisterProfessionalCreditCheckout(mux, shop.ProfessionalCreditPacks, shop.CreateProfessionalCreditOrder)
	app.RegisterInvitationPack(mux, shop.InvitationPackStatus, shop.CreateInvitationPackOrder)
	app.RegisterInvitationUpgrade(mux, shop.InvitationUpgradeStatus, shop.CreateInvitationUpgradeOrder)
	server := &http.Server{
		Addr: address, Handler: handler,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second,
	}
	log.Printf("Shaadi Planner listening on %s", address)
	log.Fatal(server.ListenAndServe())
}

var ga4MeasurementID = regexp.MustCompile(`^G-[A-Z0-9]+$`)

func storefrontAnalytics(id string) http.HandlerFunc {
	id = strings.TrimSpace(id)
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !ga4MeasurementID.MatchString(id) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"measurementID": id})
	}
}

func serverSettings(port, origin string) (address, publicOrigin string, err error) {
	if port == "" {
		return "127.0.0.1:8080", "", nil
	}
	number, err := strconv.Atoi(port)
	if err != nil || number < 1 || number > 65535 || strconv.Itoa(number) != port {
		return "", "", errors.New("PORT must be a number between 1 and 65535")
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" ||
		parsed.Host != parsed.Hostname() || !strings.Contains(parsed.Host, ".") ||
		origin != "https://"+parsed.Host {
		return "", "", errors.New("set SHAADI_WORKSPACE_ORIGIN to the HTTPS public origin without a path or port")
	}
	return ":" + port, origin, nil
}

// setContentTag names a file's version by its content. Modified times can't: after
// a rollback the file is older than the browser's copy, so the browser would keep
// the newer page, whose scripts this deploy doesn't have.
func setContentTag(w http.ResponseWriter, assets http.FileSystem, name string) {
	if name == "/" {
		name = "/index.html"
	}
	file, err := assets.Open(name)
	if err != nil {
		return
	}
	defer file.Close()
	if info, err := file.Stat(); err != nil || info.IsDir() {
		return
	}
	sum := sha256.New()
	if _, err := io.Copy(sum, file); err != nil {
		return
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%x"`, sum.Sum(nil)[:16]))
}

func routes(assets http.FileSystem, sandbox bool) *http.ServeMux {
	mux := http.NewServeMux()
	files := http.FileServer(assets)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if commerce.IsPaidFilename(path.Base(r.URL.Path)) {
			w.Header().Set("Cache-Control", "no-store")
			http.NotFound(w, r)
			return
		}
		switch strings.ToLower(path.Base(r.URL.Path)) {
		case "shaadi-planner-pro-english.zip", "shaadi-planner-pro-english-blank.xlsx",
			"shaadi_planner_pro_v1_3_1_english_blank.xlsx":
			w.Header().Set("Cache-Control", "no-store")
			http.NotFound(w, r)
			return
		}
		if r.URL.Path == "/" || r.URL.Path == "/index.html" || r.URL.Path == "/sitemap.xml" || strings.HasPrefix(r.URL.Path, "/blog/") {
			w.Header().Set("Cache-Control", "no-cache")
		}
		// These keep their names between deploys, so browsers check for a new copy.
		if path.Ext(r.URL.Path) == ".webmanifest" {
			w.Header().Set("Content-Type", "application/manifest+json")
			w.Header().Set("Cache-Control", "no-cache")
		}
		// Built files under /assets/ are named by their content, so a changed
		// file gets a new name and browsers can keep each one for a year. Only
		// files that exist: a missing one (asked for by a stale page after a
		// deploy) must not be remembered.
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			if file, err := assets.Open(r.URL.Path); err == nil {
				if info, err := file.Stat(); err == nil && !info.IsDir() {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				file.Close()
			}
		} else {
			name := r.URL.Path
			if strings.HasPrefix(name, "/blog/") && strings.HasSuffix(name, "/") {
				name += "index.html"
			}
			setContentTag(w, assets, name)
		}
		files.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /excel-kit", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/shop/essentials", http.StatusMovedPermanently)
	})
	for _, path := range []string{"/privacy", "/terms", "/refunds", "/contact", "/rsvp", "/couple", "/wedding-schedule", "/call-sheet", "/invitation-preview", "/excel-kit/purchase", "/shop", "/shop/{page}", "/invitations", "/invitations/design", "/for-wedding-planners", "/for-wedding-planners/demo", "/for-wedding-planners/pricing", "/for-wedding-planners/getting-started"} {
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			if path == "/shop/{page}" && !commerce.HasShopPage(r.PathValue("page")) {
				http.NotFound(w, r)
				return
			}
			if path != "/shop" && path != "/invitations" && path != "/for-wedding-planners" && (path != "/shop/{page}" || r.PathValue("page") == "purchase") {
				w.Header().Set("X-Robots-Tag", "noindex")
			}
			// The app page names this deploy's script files, which the next
			// deploy removes, so browsers must check for a new page each time.
			w.Header().Set("Cache-Control", "no-cache")
			if path == "/rsvp" || path == "/couple" || path == "/wedding-schedule" || path == "/call-sheet" || path == "/invitation-preview" || path == "/excel-kit/purchase" || r.PathValue("page") == "purchase" {
				w.Header().Set("Cache-Control", "no-store")
			}
			r.URL.Path = "/"
			setContentTag(w, assets, "/")
			files.ServeHTTP(w, r)
		})
	}
	mux.HandleFunc("POST /api/workbook-snapshot", workbook.SnapshotHandler)
	if sandbox {
		mux.Handle("GET /r/{token}", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-cache")
			r.URL.Path = "/"
			files.ServeHTTP(w, r)
		}))
		demo.Register(mux)
	}
	return mux
}
