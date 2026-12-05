package workspace

import (
	"io/fs"
	"net/http"
	"os"
	"regexp"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/web"
)

// Sample videos: each design's save-the-date and invite, rendered from the
// fictional Aarav & Meera wedding by video/scripts/render-samples.mjs into
// the public samples/ folder of the video bucket. The public pages ask for
// /sample-videos/<design>/v<version>/<kind>.mp4 and are sent to the file in
// S3, so the bucket's name stays out of the web build.

var (
	sampleDesign  = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)
	sampleVersion = regexp.MustCompile(`^v[1-9][0-9]{0,3}$`)
	sampleKinds   = map[string]bool{"invite.mp4": true, "save-the-date.mp4": true}
)

// sampleVideos answers 404 for every request when the video bucket is not
// configured; the pages then show the design's picture instead.
func sampleVideos(bucket, region string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		design, version, file := r.PathValue("design"), r.PathValue("version"), r.PathValue("file")
		if bucket == "" || region == "" || !sampleDesign.MatchString(design) || !sampleVersion.MatchString(version) || !sampleKinds[file] {
			http.NotFound(w, r)
			return
		}
		if _, err := fs.Stat(web.InvitationTemplates, "src/invitation/templates/"+design+"/manifest.json"); err != nil {
			http.NotFound(w, r)
			return
		}
		// A new version is a new address, so the redirect can be kept a day.
		w.Header().Set("Cache-Control", "public, max-age=86400")
		http.Redirect(w, r, "https://"+bucket+".s3."+region+".amazonaws.com/samples/"+design+"/"+version+"/"+file, http.StatusFound)
	}
}

func sampleVideoBucket() (string, string) {
	region := strings.TrimSpace(os.Getenv("SHAADI_VIDEO_REGION"))
	if region == "" {
		region = strings.TrimSpace(os.Getenv("AWS_REGION"))
	}
	return strings.TrimSpace(os.Getenv("SHAADI_VIDEO_BUCKET")), region
}
