package handlers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// ── Azure OpenAI shared types ─────────────────────────────────────────────────

// oaiMessage / oaiRequest / oaiResponse are used by PresentationHandler (JSON mode).
type oaiMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"`
}

type oaiRequest struct {
	Messages       []oaiMessage `json:"messages"`
	Temperature    float64      `json:"temperature"`
	MaxTokens      int          `json:"max_tokens"`
	ResponseFormat *oaiFormat   `json:"response_format,omitempty"`
}

type oaiFormat struct {
	Type string `json:"type"`
}

type oaiResponse struct {
	Choices []struct {
		Message oaiMessage `json:"message"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

// ── Function-calling types (used by ConversationHandler) ─────────────────────

type oaiTool struct {
	Type     string      `json:"type"` // always "function"
	Function oaiFunction `json:"function"`
}

type oaiFunction struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	Parameters  map[string]any `json:"parameters"`
}

type oaiToolCall struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

// chatMessage supports both plain text and tool-call turns.
type chatMessage struct {
	Role       string        `json:"role"`
	Content    any           `json:"content"` // may be nil for assistant tool-call turns
	ToolCalls  []oaiToolCall `json:"tool_calls,omitempty"`
	ToolCallID string        `json:"tool_call_id,omitempty"`
}

type chatRequest struct {
	Messages    []chatMessage `json:"messages"`
	Temperature float64       `json:"temperature"`
	MaxTokens   int           `json:"max_tokens"`
	Tools       []oaiTool     `json:"tools,omitempty"`
}

type chatResponse struct {
	Choices []struct {
		Message      chatMessage `json:"message"`
		FinishReason string      `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

// callAzureChat sends a chat-completion request (with optional tools) and returns the full response.
func callAzureChat(cfg PresentationConfig, req chatRequest, teacherClerkID, feature string) (chatResponse, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return chatResponse{}, err
	}

	endpoint := strings.TrimRight(cfg.AzureEndpoint, "/")
	apiURL := fmt.Sprintf(
		"%s/openai/deployments/%s/chat/completions?api-version=%s",
		endpoint, cfg.AzureDeployment, cfg.AzureAPIVersion,
	)

	httpReq, err := http.NewRequest(http.MethodPost, apiURL, bytes.NewReader(body))
	if err != nil {
		return chatResponse{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("api-key", cfg.AzureKey)

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return chatResponse{}, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return chatResponse{}, err
	}
	if resp.StatusCode != http.StatusOK {
		return chatResponse{}, fmt.Errorf("Azure OpenAI %d: %s", resp.StatusCode, string(respBody))
	}

	var cr chatResponse
	if err := json.Unmarshal(respBody, &cr); err != nil || len(cr.Choices) == 0 {
		return chatResponse{}, fmt.Errorf("bad OpenAI response: %s", string(respBody))
	}
	reportUsage(teacherClerkID, feature, cr.Usage.PromptTokens, cr.Usage.CompletionTokens)
	return cr, nil
}

// callAzureOpenAI sends a chat completion request to Azure OpenAI and returns the text content.
func callAzureOpenAI(cfg PresentationConfig, req oaiRequest, teacherClerkID, feature string) (string, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return "", err
	}

	endpoint := strings.TrimRight(cfg.AzureEndpoint, "/")
	apiURL := fmt.Sprintf(
		"%s/openai/deployments/%s/chat/completions?api-version=%s",
		endpoint, cfg.AzureDeployment, cfg.AzureAPIVersion,
	)

	httpReq, err := http.NewRequest(http.MethodPost, apiURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("api-key", cfg.AzureKey)

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Azure OpenAI %d: %s", resp.StatusCode, string(respBody))
	}

	var oaiResp oaiResponse
	if err := json.Unmarshal(respBody, &oaiResp); err != nil || len(oaiResp.Choices) == 0 {
		return "", fmt.Errorf("bad OpenAI response")
	}
	reportUsage(teacherClerkID, feature, oaiResp.Usage.PromptTokens, oaiResp.Usage.CompletionTokens)

	return extractContent(oaiResp.Choices[0].Message.Content)
}

func extractContent(content any) (string, error) {
	switch v := content.(type) {
	case string:
		return v, nil
	default:
		b, err := json.Marshal(v)
		return string(b), err
	}
}
