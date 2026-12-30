package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

func TestStorefrontAnalytics(t *testing.T) {
	for _, id := range []string{"", "555057816", "G-INVALID/ID"} {
		response := httptest.NewRecorder()
		storefrontAnalytics(id)(response, httptest.NewRequest("GET", "/api/storefront-analytics", nil))
		if response.Code != http.StatusNoContent || response.Body.Len() != 0 {
			t.Errorf("invalid GA4 ID %q produced status %d and body %q", id, response.Code, response.Body.String())
		}
	}
	response := httptest.NewRecorder()
	storefrontAnalytics(" G-TEST123 ")(response, httptest.NewRequest("GET", "/api/storefront-analytics", nil))
	var config map[string]string
	err := json.Unmarshal(response.Body.Bytes(), &config)
	if err != nil || response.Code != http.StatusOK || config["measurementID"] != "G-TEST123" {
		t.Errorf("GA4 configuration response %d %s: %v", response.Code, response.Body.String(), err)
	}
}

func TestPaidKitCannotBeServedAsStaticFile(t *testing.T) {
	assets := fstest.MapFS{
		"index.html":                     {Data: []byte("storefront")},
		"Shaadi-Planner-Pro-English.zip": {Data: []byte("private")},
		"downloads/Shaadi_Planner_Pro_V1_3_1_English_Launch_Package.zip": {Data: []byte("private")},
		"Shaadi-Planner-Pro-English-Blank.xlsx":                          {Data: []byte("private")},
		"sample.csv":                                                     {Data: []byte("public")},
		"assets/index-abc123.js":                                         {Data: []byte("script")},
		"Shaadi_WhatsApp_Vendor_Message_Pack.pdf":                        {Data: []byte("private")},
		"downloads/Shaadi_Planner_Pro_All_in_One_English_v1.0.zip":       {Data: []byte("private")},
	}
	mux := routes(http.FS(assets), false)
	for path, want := range map[string]int{
		"/Shaadi-Planner-Pro-English.zip":                                 404,
		"/downloads/Shaadi_Planner_Pro_V1_3_1_English_Launch_Package.zip": 404,
		"/Shaadi-Planner-Pro-English-Blank.xlsx":                          404,
		"/sample.csv":                                                     200, "/excel-kit": 301, "/excel-kit/purchase": 200,
		"/Shaadi_WhatsApp_Vendor_Message_Pack.pdf":                  404,
		"/downloads/Shaadi_Planner_Pro_All_in_One_English_v1.0.zip": 404,
		"/shop": 200, "/shop/purchase": 200, "/shop/wedding-pass": 200, "/shop/all-in-one": 200, "/shop/unknown": 404,
		"/invitations": 200, "/invitations/design": 200, "/for-wedding-planners": 200, "/for-wedding-planners/demo": 200, "/for-wedding-planners/pricing": 200, "/for-wedding-planners/getting-started": 200,
	} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Errorf("%s returned %d, want %d", path, w.Code, want)
		}
	}
	// Public sales pages can be found in search; private and checkout pages cannot.
	for path, indexed := range map[string]bool{"/invitations": true, "/invitations/design": false, "/for-wedding-planners": true, "/for-wedding-planners/demo": false, "/for-wedding-planners/pricing": false, "/for-wedding-planners/getting-started": false, "/shop": true, "/invitation-preview": false, "/shop/purchase": false} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if got := w.Header().Get("X-Robots-Tag") == ""; got != indexed {
			t.Errorf("%s indexable = %v, want %v", path, got, indexed)
		}
	}
	// The app page lists this deploy's script files, so browsers must check
	// for a new copy each time; a stale copy loads files the deploy removed.
	for path, want := range map[string]string{"/": "no-cache", "/invitations": "no-cache", "/for-wedding-planners": "no-cache", "/for-wedding-planners/demo": "no-cache", "/for-wedding-planners/pricing": "no-cache", "/for-wedding-planners/getting-started": "no-cache", "/shop": "no-cache",
		"/shop/all-in-one": "no-cache", "/rsvp": "no-store", "/couple": "no-store", "/sample.csv": "",
		// Built files are named by content, so they are kept for a year; a
		// missing one is not cached, or a stale page could never recover.
		"/assets/index-abc123.js": "public, max-age=31536000, immutable", "/assets/index-gone99.js": "", "/assets/": ""} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if got := w.Header().Get("Cache-Control"); got != want {
			t.Errorf("%s Cache-Control = %q, want %q", path, got, want)
		}
	}
}

func TestRolledBackPageReplacesTheNewerCopy(t *testing.T) {
	now := time.Now()
	page := func(body string, modified time.Time) *http.ServeMux {
		return routes(http.FS(fstest.MapFS{
			"index.html":            {Data: []byte(body), ModTime: modified},
			"app.webmanifest":       {Data: []byte("{}"), ModTime: modified},
			"assets/index-abc12.js": {Data: []byte("script"), ModTime: modified},
		}), false)
	}
	get := func(mux *http.ServeMux, path string, held http.Header) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", path, nil)
		if held != nil {
			r.Header.Set("If-None-Match", held.Get("ETag"))
			r.Header.Set("If-Modified-Since", held.Get("Last-Modified"))
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	newer, older := page("newer", now), page("older", now.Add(-time.Hour))
	for _, path := range []string{"/", "/shop", "/for-wedding-planners"} {
		held := get(newer, path, nil).Header()
		if held.Get("ETag") == "" {
			t.Fatalf("%s has no ETag", path)
		}
		if w := get(newer, path, held); w.Code != http.StatusNotModified {
			t.Errorf("%s unchanged returned %d", path, w.Code)
		}
		if w := get(older, path, held); w.Code != http.StatusOK || w.Body.String() != "older" {
			t.Errorf("%s after a rollback returned %d %q", path, w.Code, w.Body.String())
		}
	}
	manifest := get(newer, "/app.webmanifest", nil).Header()
	if manifest.Get("Content-Type") != "application/manifest+json" || manifest.Get("Cache-Control") != "no-cache" || manifest.Get("ETag") == "" {
		t.Errorf("manifest headers: %v", manifest)
	}
	if w := get(newer, "/missing.png", nil); w.Code != http.StatusNotFound || w.Header().Get("ETag") != "" {
		t.Errorf("missing file returned %d %v", w.Code, w.Header())
	}
}

func TestHostedPlanner(t *testing.T) {
	const origin = "https://planner.example.com"
	for _, invalid := range []string{"", "http://planner.example.com", origin + "/", origin + "?x=1", "https://user@planner.example.com"} {
		if _, _, err := serverSettings("8080", invalid); err == nil {
			t.Errorf("accepted invalid public origin %q", invalid)
		}
	}
	address, public, err := serverSettings("8081", origin)
	if err != nil || address != ":8081" || public != origin {
		t.Fatalf("wrong hosted settings: %q %q %v", address, public, err)
	}
	mux := routes(http.Dir("web/dist"), false)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	handler := httpx.HostedOnly(origin, mux)
	for _, test := range []struct {
		method, host, path, source string
		want                       int
	}{
		{"GET", "healthcheck.railway.app", "/healthz", "", 200},
		{"GET", "healthcheck.railway.app", "/api/wedding", "", 403},
		{"GET", "planner.example.com", "/healthz", origin, 200},
		{"GET", "other.example.com", "/healthz", "", 403},
		{"GET", "planner.example.com", "/healthz", "https://other.example.com", 403},
		{"GET", "planner.example.com", "/api/wedding", "", 404},
		{"POST", "planner.example.com", "/api/import", origin, 405},
	} {
		req := httptest.NewRequest(test.method, "http://"+test.host+test.path, nil)
		req.Header.Set("Origin", test.source)
		req.Header.Set("X-Forwarded-Host", "planner.example.com")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		if response.Code != test.want {
			t.Errorf("%s %s%s returned %d, want %d", test.method, test.host, test.path, response.Code, test.want)
		}
	}
}

func TestGuideCache(t *testing.T) {
	mux := routes(http.FS(fstest.MapFS{
		"blog/index.html":      {Data: []byte("index")},
		"blog/post/index.html": {Data: []byte("article")},
		"blog/feed.xml":        {Data: []byte("feed")},
		"sitemap.xml":          {Data: []byte("map")},
	}), false)
	for _, path := range []string{"/blog/", "/blog/post/", "/blog/feed.xml", "/sitemap.xml"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		tag := w.Header().Get("ETag")
		if w.Code != 200 || tag == "" || w.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("%s: %d %v", path, w.Code, w.Header())
		}
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("If-None-Match", tag)
		w = httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != 304 {
			t.Errorf("%s: got %d on revalidation", path, w.Code)
		}
	}
}
