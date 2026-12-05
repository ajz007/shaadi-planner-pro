package workspace

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSampleVideos(t *testing.T) {
	handler := sampleVideos("spp-video-123-us-west-1", "us-west-1")
	for _, c := range []struct {
		design, version, file string
		want                  int
		location              string
	}{
		{"royal-scroll", "v1", "invite.mp4", http.StatusFound, "https://spp-video-123-us-west-1.s3.us-west-1.amazonaws.com/samples/royal-scroll/v1/invite.mp4"},
		{"celestial-night", "v12", "save-the-date.mp4", http.StatusFound, "https://spp-video-123-us-west-1.s3.us-west-1.amazonaws.com/samples/celestial-night/v12/save-the-date.mp4"},
		{"no-such-design", "v1", "invite.mp4", http.StatusNotFound, ""},
		{"royal-scroll", "1", "invite.mp4", http.StatusNotFound, ""},
		{"royal-scroll", "v0", "invite.mp4", http.StatusNotFound, ""},
		{"royal-scroll", "v1", "family.mp4", http.StatusNotFound, ""},
		{"..", "v1", "invite.mp4", http.StatusNotFound, ""},
		{"Royal-Scroll", "v1", "invite.mp4", http.StatusNotFound, ""},
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/sample-videos/x/v1/invite.mp4", nil)
		r.SetPathValue("design", c.design)
		r.SetPathValue("version", c.version)
		r.SetPathValue("file", c.file)
		handler(w, r)
		if w.Code != c.want || w.Header().Get("Location") != c.location {
			t.Errorf("%s/%s/%s: got %d %q, want %d %q", c.design, c.version, c.file, w.Code, w.Header().Get("Location"), c.want, c.location)
		}
	}
	// Without a bucket the pages fall back to pictures.
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/sample-videos/royal-scroll/v1/invite.mp4", nil)
	r.SetPathValue("design", "royal-scroll")
	r.SetPathValue("version", "v1")
	r.SetPathValue("file", "invite.mp4")
	sampleVideos("", "")(w, r)
	if w.Code != http.StatusNotFound {
		t.Errorf("unconfigured: got %d, want 404", w.Code)
	}
}
