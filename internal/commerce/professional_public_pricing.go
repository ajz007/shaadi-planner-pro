package commerce

import (
	"net/http"
	"os"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type professionalPublicOffer struct {
	Published bool                     `json:"published"`
	OnSale    bool                     `json:"onSale"`
	Packs     []professionalCreditPack `json:"packs"`
}

// Public prices are an explicit, independent opt-in. Never expose private
// test pricing, order history, organization identifiers or checkout codes.
// Invalid preview-only configuration hides quotes, not existing products.
// Checkout remains server-authoritative and requires its original flags.
func (s *Shop) publicProfessionalOffer() professionalPublicOffer {
	result := professionalPublicOffer{Packs: []professionalCreditPack{}}
	if s == nil || s.mode != "live" || os.Getenv("SHAADI_PROFESSIONAL_PUBLIC_PRICES") != "1" ||
		os.Getenv("SHAADI_PROFESSIONAL_PILOT") != "1" || os.Getenv("SHAADI_PROFESSIONAL_CREDITS") != "1" ||
		os.Getenv("SHAADI_FAMILY_PASS_REQUIRED") != "1" {
		return result
	}
	packs := s.professionalPacks
	if !s.acceptProfessionalCredits {
		var err error
		packs, err = parseProfessionalCreditPacks(os.Getenv("SHAADI_PROFESSIONAL_CREDIT_PACKS"))
		if err != nil {
			return result
		}
	}
	if len(packs) == 0 {
		return result
	}
	result.Published = true
	result.OnSale = s.acceptProfessionalCredits
	result.Packs = packs
	return result
}

func (s *Shop) registerPublicProfessionalPricing(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/professional-pricing", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		httpx.Reply(w, http.StatusOK, s.publicProfessionalOffer())
	})
}
