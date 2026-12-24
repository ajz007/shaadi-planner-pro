package workspace

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"image/png"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const (
	maxLogoUpload = 120 << 10
	maxLogoStored = 256 << 10
	maxLogoSide   = 600
)

var (
	brandColor   = regexp.MustCompile(`^#[0-9a-f]{6}$`)
	logoFileName = regexp.MustCompile(`^([0-9a-f]{64})\.png$`)
)

// agencyBrand is what an agency shows of itself on a page. Color is empty, or like #7b2346.
type agencyBrand struct {
	Name    string `json:"name"`
	LogoURL string `json:"logoUrl,omitempty"`
	Color   string `json:"color,omitempty"`
}

// professionalBrand is the owner's own view of it, to edit.
type professionalBrand struct {
	LogoURL    string `json:"logoUrl"`
	Color      string `json:"color"`
	GuestPages bool   `json:"guestPages"`
	Revision   int    `json:"revision"`
}

// logoURL and brandJoin go with a query that reads professional_organizations o.
const logoURL = `COALESCE('/media/logos/'||b.logo_name||'.png','')`
const brandJoin = ` LEFT JOIN professional_brands b ON b.organization_id=o.id `

func (a *workspaceHTTP) readProfessionalBrand(ctx context.Context, org string) (*professionalBrand, error) {
	brand := &professionalBrand{}
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT `+logoURL+`,b.color,b.guest_pages,b.revision
		FROM professional_brands b WHERE b.organization_id=$1`, org), &brand.LogoURL, &brand.Color, &brand.GuestPages, &brand.Revision)
	if errors.Is(err, errWorkspaceNotFound) {
		err = nil
	}
	return brand, err
}

// guestBrand is the agency to name on a wedding's guest pages: only one whose owner
// chose to appear there.
func (a *workspaceHTTP) guestBrand(ctx context.Context, db workspaceQueryer, wedding string) (*agencyBrand, error) {
	if !a.professionalPilot {
		return nil, nil
	}
	var brand agencyBrand
	err := scanWorkspace(db.QueryRowContext(ctx, `SELECT o.name,`+logoURL+`,b.color FROM professional_organization_weddings p
		JOIN professional_organizations o ON o.id=p.organization_id
		JOIN professional_brands b ON b.organization_id=o.id AND b.guest_pages
		WHERE p.wedding_id=$1`, wedding), &brand.Name, &brand.LogoURL, &brand.Color)
	if errors.Is(err, errWorkspaceNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &brand, nil
}

// cleanLogo checks a PNG and writes it again, which leaves out anything but the picture.
func cleanLogo(data []byte) ([]byte, bool) {
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || len(data) > maxLogoUpload || config.Width > maxLogoSide || config.Height > maxLogoSide {
		return nil, false
	}
	picture, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, false
	}
	var clean bytes.Buffer
	if err := png.Encode(&clean, picture); err != nil || clean.Len() > maxLogoStored {
		return nil, false
	}
	return clean.Bytes(), true
}

func (a *workspaceHTTP) saveProfessionalBrand(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Color      string
		Logo       []byte
		RemoveLogo bool
		GuestPages bool
		Revision   int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	color := strings.ToLower(input.Color)
	if (color != "" && !brandColor.MatchString(color)) || (input.RemoveLogo && len(input.Logo) > 0) || input.Revision < 0 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	var logo []byte
	var name sql.NullString
	if len(input.Logo) > 0 {
		clean, ok := cleanLogo(input.Logo)
		if !ok {
			httpx.Fail(w, http.StatusUnprocessableEntity, "This logo could not be used. Choose a simpler picture.")
			return
		}
		sum := sha256.Sum256(append([]byte(strings.ToLower(org)+":"), clean...))
		logo, name = clean, sql.NullString{String: hex.EncodeToString(sum[:]), Valid: true}
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	var saved int
	err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_brands AS b (organization_id,color,logo_name,logo,guest_pages)
		VALUES ($1,$2,$3,$4,$5) ON CONFLICT (organization_id) DO UPDATE SET color=EXCLUDED.color,guest_pages=EXCLUDED.guest_pages,
			logo_name=CASE WHEN $6 THEN NULL ELSE COALESCE(EXCLUDED.logo_name,b.logo_name) END,
			logo=CASE WHEN $6 THEN NULL ELSE COALESCE(EXCLUDED.logo,b.logo) END,
			revision=b.revision+1,updated_at=now()
		WHERE b.revision=$7 RETURNING b.revision`, org, color, name, logo, input.GuestPages, input.RemoveLogo, input.Revision), &saved)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, runSheetConflict(err))
		return
	}
	brand, err := a.readProfessionalBrand(ctx, org)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, brand)
}

// logoFile serves a logo by its name, which changes with the picture.
func (a *workspaceHTTP) logoFile(w http.ResponseWriter, r *http.Request) {
	var logo []byte
	err := errWorkspaceNotFound
	match := logoFileName.FindStringSubmatch(r.PathValue("file"))
	if match != nil {
		err = scanWorkspace(a.store.db.QueryRowContext(r.Context(), "SELECT logo FROM professional_brands WHERE logo_name=$1", match[1]), &logo)
	}
	if err != nil {
		w.Header().Set("Cache-Control", "no-store")
		if errors.Is(err, errWorkspaceNotFound) {
			http.NotFound(w, r)
			return
		}
		log.Printf("Could not load an agency logo: %T", err)
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Cache-Control", photoCacheControl)
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Length", strconv.Itoa(len(logo)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(logo)
}
