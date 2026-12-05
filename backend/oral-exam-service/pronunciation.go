package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
)

type pronAssessmentConfig struct {
	ReferenceText           string `json:"ReferenceText"`
	GradingSystem           string `json:"GradingSystem"`
	Granularity             string `json:"Granularity"`
	Dimension               string `json:"Dimension"`
	EnableProsodyAssessment string `json:"EnableProsodyAssessment"`
	EnableMiscue            string `json:"EnableMiscue"`
}

type pronResponse struct {
	RecognitionStatus string `json:"RecognitionStatus"`
	NBest             []struct {
		AccuracyScore     float64 `json:"AccuracyScore"`
		FluencyScore      float64 `json:"FluencyScore"`
		ProsodyScore      float64 `json:"ProsodyScore"`
		CompletenessScore float64 `json:"CompletenessScore"`
		PronScore         float64 `json:"PronScore"`
		Words []struct {
			Word          string  `json:"Word"`
			AccuracyScore float64 `json:"AccuracyScore"`
			ErrorType     string  `json:"ErrorType"`
			Syllables     []struct {
				Syllable      string  `json:"Syllable"`
				AccuracyScore float64 `json:"AccuracyScore"`
			} `json:"Syllables"`
		} `json:"Words"`
	} `json:"NBest"`
}

type batchPronResponse struct {
	NBest []struct {
		PronunciationAssessment struct {
			AccuracyScore     float64 `json:"AccuracyScore"`
			FluencyScore      float64 `json:"FluencyScore"`
			ProsodyScore      float64 `json:"ProsodyScore"`
			CompletenessScore float64 `json:"CompletenessScore"`
			PronScore         float64 `json:"PronScore"`
		} `json:"PronunciationAssessment"`
		Words []struct {
			Word string `json:"Word"`
			PronunciationAssessment struct {
				AccuracyScore float64 `json:"AccuracyScore"`
				ErrorType     string  `json:"ErrorType"`
			} `json:"PronunciationAssessment"`
			Syllables []struct {
				Syllable string `json:"Syllable"`
				PronunciationAssessment struct {
					AccuracyScore float64 `json:"AccuracyScore"`
				} `json:"PronunciationAssessment"`
			} `json:"Syllables"`
			Phonemes []struct {
				Phoneme string `json:"Phoneme"`
				PronunciationAssessment struct {
					AccuracyScore float64 `json:"AccuracyScore"`
				} `json:"PronunciationAssessment"`
			} `json:"Phonemes"`
		} `json:"Words"`
	} `json:"NBest"`
}

type batchTranscriptionLinks struct {
	Files string `json:"files"`
}

type batchTranscriptionStatus struct {
	Status          string                  `json:"status"`
	Links           batchTranscriptionLinks `json:"links"`
	LinksUnderscore batchTranscriptionLinks `json:"_links"`
}

func (s batchTranscriptionStatus) filesURL() string {
	if s.Links.Files != "" {
		return s.Links.Files
	}
	return s.LinksUnderscore.Files
}

type batchTranscriptionFiles struct {
	Values []struct {
		Kind string `json:"kind"`
		Links struct {
			ContentURL string `json:"contentUrl"`
		} `json:"links"`
	} `json:"values"`
}

// Phoneme granularity + EnableMiscue gives the best mispronunciation detection.
// AssessPronunciation calls the Azure Speech REST API for pronunciation assessment.
// referenceText is optional; if empty, runs unscripted assessment.
func AssessPronunciation(wavPath, speechKey, region, referenceText string) (*SpeakerScore, error) {
	audioData, err := os.ReadFile(wavPath)
	if err != nil {
		return nil, fmt.Errorf("read audio: %w", err)
	}

	// Audio must be ≤30s for pronunciation assessment
	cfg := pronAssessmentConfig{
		ReferenceText:           referenceText,
		GradingSystem:           "HundredMark",
		Granularity:             "Phoneme",
		Dimension:               "Comprehensive",
		EnableProsodyAssessment: "true",
		EnableMiscue:            "true",
	}
	cfgJSON, _ := json.Marshal(cfg)
	cfgHeader := base64.StdEncoding.EncodeToString(cfgJSON)

	url := fmt.Sprintf("https://%s.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed", region)

	req, err := http.NewRequest("POST", url, nil)
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Ocp-Apim-Subscription-Key", speechKey)
	req.Header.Set("Pronunciation-Assessment", cfgHeader)
	req.Header.Set("Content-Type", "audio/wav; codecs=audio/pcm; samplerate=16000")
	req.Header.Set("Accept", "application/json")
	req.Body = io.NopCloser(io.NewSectionReader(newBytesReaderAt(audioData), 0, int64(len(audioData))))
	req.ContentLength = int64(len(audioData))

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("request: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("pronunciation API returned %d: %s", resp.StatusCode, string(body))
	}
	var result pronResponse
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("parse response: %w", err)
	}
	if len(result.NBest) > 0 {
		var sb strings.Builder
		for i, w := range result.NBest[0].Words {
			if i > 0 {
				sb.WriteByte(' ')
			}
			fmt.Fprintf(&sb, "%s:%.2f(%s)", w.Word, w.AccuracyScore, w.ErrorType)
		}
		log.Printf("pronunciation words: %s", sb.String())
	}

	if result.RecognitionStatus != "Success" || len(result.NBest) == 0 {
		return nil, fmt.Errorf("recognition failed: %s", result.RecognitionStatus)
	}

	best := result.NBest[0]
	score := &SpeakerScore{
		AccuracyScore:     best.AccuracyScore,
		FluencyScore:      best.FluencyScore,
		ProsodyScore:      best.ProsodyScore,
		CompletenessScore: best.CompletenessScore,
		PronScore:         best.PronScore,
	}
	for _, w := range best.Words {
		word := WordScore{
			Word:          w.Word,
			AccuracyScore: w.AccuracyScore,
			ErrorType:     w.ErrorType,
		}
		for _, s := range w.Syllables {
			word.Syllables = append(word.Syllables, Syllable{
				Syllable:      s.Syllable,
				AccuracyScore: s.AccuracyScore,
			})
		}
		score.Words = append(score.Words, word)
	}

	return score, nil
}

func AssessPronunciationBatch(wavPath, speechKey, region, referenceText string) (*SpeakerScore, error) {
	blobName := fmt.Sprintf("pron-temp/%s.wav", uuid.New().String())
	if err := UploadToBlob(wavPath, blobName); err != nil {
		return nil, fmt.Errorf("upload audio to blob: %w", err)
	}
	defer DeleteFromBlob(blobName)

	sasURL, err := GetBlobSASURL(blobName)
	if err != nil {
		return nil, fmt.Errorf("generate blob sas url: %w", err)
	}

	payload := map[string]interface{}{
		"contentUrls": []string{sasURL},
		"locale":      "en-US",
		"displayName": "pronunciation-assessment",
		"properties": map[string]interface{}{
			"wordLevelTimestampsEnabled": true,
			"pronunciationAssessmentProperties": map[string]interface{}{
				"referenceText":            referenceText,
				"gradingSystem":            "HundredMark",
				"granularity":              "Phoneme",
				"enableMiscue":             true,
				"enableProsodyAssessment":  true,
			},
		},
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal transcription payload: %w", err)
	}

	transcriptionURL := fmt.Sprintf("https://%s.api.cognitive.microsoft.com/speechtotext/v3.2/transcriptions", region)
	req, err := http.NewRequest("POST", transcriptionURL, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("create transcription request: %w", err)
	}
	req.Header.Set("Ocp-Apim-Subscription-Key", speechKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call transcription api: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated {
		respBody, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("transcription request failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	location := resp.Header.Get("Location")
	if location == "" {
		return nil, fmt.Errorf("transcription response missing location header")
	}

	deadline := time.Now().Add(120 * time.Second)
	var filesURL string
	for {
		if time.Now().After(deadline) {
			return nil, fmt.Errorf("transcription timed out")
		}

		statusReq, err := http.NewRequest("GET", location, nil)
		if err != nil {
			return nil, fmt.Errorf("create transcription status request: %w", err)
		}
		statusReq.Header.Set("Ocp-Apim-Subscription-Key", speechKey)

		statusResp, err := http.DefaultClient.Do(statusReq)
		if err != nil {
			return nil, fmt.Errorf("poll transcription status: %w", err)
		}
		statusBody, _ := io.ReadAll(statusResp.Body)
		log.Printf("transcription status body: %s", statusBody)
		statusResp.Body.Close()

		if statusResp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("transcription status request failed (%d)", statusResp.StatusCode)
		}

		var status batchTranscriptionStatus
		if err := json.Unmarshal(statusBody, &status); err != nil {
			return nil, fmt.Errorf("parse transcription status: %w", err)
		}

		switch status.Status {
		case "Succeeded":
			filesURL = status.filesURL()
			if filesURL == "" {
				return nil, fmt.Errorf("transcription status missing files link")
			}
		case "Failed":
			return nil, fmt.Errorf("batch transcription failed")
		default:
			time.Sleep(3 * time.Second)
			continue
		}
		break
	}

	filesReq, err := http.NewRequest("GET", filesURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create transcription files request: %w", err)
	}
	filesReq.Header.Set("Ocp-Apim-Subscription-Key", speechKey)

	filesResp, err := http.DefaultClient.Do(filesReq)
	if err != nil {
		return nil, fmt.Errorf("fetch transcription files: %w", err)
	}
	defer filesResp.Body.Close()

	if filesResp.StatusCode != http.StatusOK {
		respBody, _ := io.ReadAll(filesResp.Body)
		return nil, fmt.Errorf("fetch transcription files failed (%d): %s", filesResp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var files batchTranscriptionFiles
	if err := json.NewDecoder(filesResp.Body).Decode(&files); err != nil {
		return nil, fmt.Errorf("parse transcription files list: %w", err)
	}
	if len(files.Values) == 0 {
		return nil, fmt.Errorf("transcription files list empty")
	}
	var contentURL string
	for _, f := range files.Values {
		if f.Kind == "Transcription" {
			contentURL = f.Links.ContentURL
			break
		}
	}
	if contentURL == "" {
		return nil, fmt.Errorf("transcription file missing content url or kind 'Transcription'")
	}

	contentResp, err := http.Get(contentURL)
	if err != nil {
		return nil, fmt.Errorf("download transcription content: %w", err)
	}
	defer contentResp.Body.Close()

	if contentResp.StatusCode != http.StatusOK {
		respBody, _ := io.ReadAll(contentResp.Body)
		return nil, fmt.Errorf("download transcription content failed (%d): %s", contentResp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var batchResp batchPronResponse
	if err := json.NewDecoder(contentResp.Body).Decode(&batchResp); err != nil {
		return nil, fmt.Errorf("parse transcription results: %w", err)
	}

	if len(batchResp.NBest) == 0 {
		return nil, fmt.Errorf("transcription results missing nbest data")
	}

	best := batchResp.NBest[0]
	pa := best.PronunciationAssessment
	score := &SpeakerScore{
		AccuracyScore:     pa.AccuracyScore,
		FluencyScore:      pa.FluencyScore,
		ProsodyScore:      pa.ProsodyScore,
		CompletenessScore: pa.CompletenessScore,
		PronScore:         pa.PronScore,
	}

	for _, w := range best.Words {
		word := WordScore{
			Word:          w.Word,
			AccuracyScore: w.PronunciationAssessment.AccuracyScore,
			ErrorType:     w.PronunciationAssessment.ErrorType,
		}
		for _, s := range w.Syllables {
			word.Syllables = append(word.Syllables, Syllable{
				Syllable:      s.Syllable,
				AccuracyScore: s.PronunciationAssessment.AccuracyScore,
			})
		}
		score.Words = append(score.Words, word)
	}

	return score, nil
}

// ExtractAudioSegment extracts a segment from a WAV file using FFmpeg.
func ExtractAudioSegment(inputPath string, startMs, durationMs int64, outputPath string) error {
	startSec := float64(startMs) / 1000.0
	durSec := float64(durationMs) / 1000.0
	cmd := exec.Command("ffmpeg", "-y",
		"-ss", fmt.Sprintf("%.3f", startSec),
		"-i", inputPath,
		"-t", fmt.Sprintf("%.3f", durSec),
		"-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
		outputPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("ffmpeg segment: %w\n%s", err, out)
	}
	return nil
}

// ConcatenateWavFiles joins multiple WAV files into one using FFmpeg.
func ConcatenateWavFiles(inputs []string, outputPath string) error {
	if len(inputs) == 1 {
		// Just copy
		data, err := os.ReadFile(inputs[0])
		if err != nil {
			return err
		}
		return os.WriteFile(outputPath, data, 0644)
	}

	listFile := filepath.Join(filepath.Dir(outputPath), "concat_list.txt")
	f, err := os.Create(listFile)
	if err != nil {
		return err
	}
	for _, inp := range inputs {
		fmt.Fprintf(f, "file '%s'\n", inp)
	}
	f.Close()
	defer os.Remove(listFile)

	cmd := exec.Command("ffmpeg", "-y",
		"-f", "concat", "-safe", "0",
		"-i", listFile,
		"-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
		outputPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("ffmpeg concat: %w\n%s", err, out)
	}
	return nil
}

type bytesReaderAt struct {
	data []byte
}

func newBytesReaderAt(data []byte) *bytesReaderAt {
	return &bytesReaderAt{data: data}
}

func (b *bytesReaderAt) ReadAt(p []byte, off int64) (int, error) {
	if off >= int64(len(b.data)) {
		return 0, io.EOF
	}
	n := copy(p, b.data[off:])
	if n < len(p) {
		return n, io.EOF
	}
	return n, nil
}
