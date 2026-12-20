package commerce

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPublicProfessionalPricing(t *testing.T) {
	for _, key := range []string{"SHAADI_PROFESSIONAL_PILOT", "SHAADI_PROFESSIONAL_CREDITS", "SHAADI_FAMILY_PASS_REQUIRED"} {
		t.Setenv(key, "1")
	}
	t.Setenv("SHAADI_PROFESSIONAL_PUBLIC_PRICES", "")
	t.Setenv("SHAADI_PROFESSIONAL_CREDIT_PACKS", "5:749900,1:199900")
	live := &Shop{mode: "live"}
	check := func(s *Shop, published, onSale bool, number int) {
		t.Helper()
		mux := http.NewServeMux()
		s.registerPublicProfessionalPricing(mux)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/professional-pricing", nil))
		var result professionalPublicOffer
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" || result.Published != published || result.OnSale != onSale || len(result.Packs) != number {
			t.Fatalf("pricing response %d %s: %v", w.Code, w.Body, err)
		}
	}
	check(live, false, false, 0)
	t.Setenv("SHAADI_PROFESSIONAL_PUBLIC_PRICES", "1")
	check(nil, false, false, 0)
	check(&Shop{mode: "test", acceptProfessionalCredits: true, professionalPacks: []professionalCreditPack{{1, 100}}}, false, false, 0)
	check(live, true, false, 2)
	live.acceptProfessionalCredits = true
	live.professionalPacks = []professionalCreditPack{{2, 50000}}
	check(live, true, true, 1)
	t.Setenv("SHAADI_PROFESSIONAL_CREDITS", "0")
	check(live, false, false, 0)
	t.Setenv("SHAADI_PROFESSIONAL_CREDITS", "1")
	t.Setenv("SHAADI_PROFESSIONAL_CREDIT_PACKS", "invalid")
	check(&Shop{mode: "live"}, false, false, 0)
}
