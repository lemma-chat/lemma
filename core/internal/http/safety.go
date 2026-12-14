package http

import (
	"errors"
	"net/http"
	"strings"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/go-chi/chi/v5"
)

// Keep sign-out, consent, account and password recovery available even
// before the person accepts. Guard native writes to collaborative resources.
func (h *identityHandlers) mobileTerms(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/api/v1/")
		if h.nativeClient(r) && (r.Method == "POST" || r.Method == "PATCH" || r.Method == "PUT") &&
			(strings.HasPrefix(path, "chats") || strings.HasPrefix(path, "messages/") || strings.HasPrefix(path, "knowledge/") || strings.HasPrefix(path, "agents/") || strings.HasPrefix(path, "scheduled-messages")) {
			ok, err := h.service.MobileTermsAccepted(r.Context(), authFromContext(r.Context()).User)
			if err != nil {
				h.internalError(w, r, err)
				return
			}
			if !ok {
				h.writeError(w, r, 403, "forbidden", "Accept the current terms first.")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (h *identityHandlers) safetyRoutes(r chi.Router) {
	r.Get("/me/safety", h.getSafety)
	r.Put("/me/safety", h.acceptSafety)
	r.With(h.actorRateLimit("account-delete", h.ownershipRate)).Post("/me/delete", h.deleteAccount)
	r.Put("/me/blocks/{actorID}", h.blockActor)
	r.Delete("/me/blocks/{actorID}", h.blockActor)
	r.Post("/safety/reports", h.reportAbuse)
	r.Get("/safety/reports", h.listReports)
	r.Post("/safety/reports/{reportID}/resolve", h.resolveReport)
}

func (h *identityHandlers) safetyResult(w http.ResponseWriter, r *http.Request, value any, err error) {
	switch {
	case errors.Is(err, identity.ErrReauthentication):
		h.writeError(w, r, 403, "reauthentication_failed", "Current password is incorrect.")
	case errors.Is(err, identity.ErrTransferOwnership):
		h.writeError(w, r, 409, "ownership_transfer_required", "Transfer workspace ownership before deleting the account.")
	case errors.Is(err, identity.ErrForbidden):
		h.writeError(w, r, 403, "forbidden", "Access denied.")
	case errors.Is(err, identity.ErrNotFound):
		h.writeError(w, r, 404, "not_found", "Not found.")
	case identity.IsValidationError(err):
		h.writeError(w, r, 422, "validation_failed", err.Error())
	case err != nil:
		h.internalError(w, r, err)
	case value != nil:
		writeJSON(h.logger, w, 200, value)
	default:
		w.WriteHeader(204)
	}
}

func (h *identityHandlers) getSafety(w http.ResponseWriter, r *http.Request) {
	state, err := h.service.Safety(r.Context(), authFromContext(r.Context()).User)
	h.safetyResult(w, r, state, err)
}
func (h *identityHandlers) acceptSafety(w http.ResponseWriter, r *http.Request) {
	var input identity.ConsentInput
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, 400, "invalid_request", err.Error())
		return
	}
	err := h.service.Consent(r.Context(), authFromContext(r.Context()).User, input)
	h.safetyResult(w, r, nil, err)
}
func (h *identityHandlers) blockActor(w http.ResponseWriter, r *http.Request) {
	err := h.service.Block(r.Context(), authFromContext(r.Context()).User, chi.URLParam(r, "actorID"), r.Method == http.MethodPut)
	h.safetyResult(w, r, nil, err)
}
func (h *identityHandlers) reportAbuse(w http.ResponseWriter, r *http.Request) {
	var input identity.ReportInput
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, 400, "invalid_request", err.Error())
		return
	}
	err := h.service.ReportAbuse(r.Context(), authFromContext(r.Context()).User, input)
	h.safetyResult(w, r, nil, err)
}
func (h *identityHandlers) listReports(w http.ResponseWriter, r *http.Request) {
	items, err := h.service.Reports(r.Context(), authFromContext(r.Context()).User)
	h.safetyResult(w, r, items, err)
}
func (h *identityHandlers) resolveReport(w http.ResponseWriter, r *http.Request) {
	err := h.service.ResolveReport(r.Context(), authFromContext(r.Context()).User, chi.URLParam(r, "reportID"))
	h.safetyResult(w, r, nil, err)
}
func (h *identityHandlers) deleteAccount(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Password string `json:"current_password"`
	}
	if err := decodeJSON(w, r, &input); err != nil {
		h.writeError(w, r, 400, "invalid_request", err.Error())
		return
	}
	auth := authFromContext(r.Context())
	ids, err := h.service.DeleteAccount(r.Context(), auth.User, auth.Identity.SessionID, input.Password)
	if err == nil {
		h.clearRefreshCookie(w)
		if h.revokeRealtimeSession != nil {
			for _, id := range ids {
				h.revokeRealtimeSession(id)
			}
		}
	}
	h.safetyResult(w, r, nil, err)
}
