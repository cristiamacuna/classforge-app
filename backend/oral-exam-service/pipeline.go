package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"unicode"
)

// segmentCachePath returns the pre-extracted segment file path for a given exam audio and index.
func segmentCachePath(audioRef string, idx int) string {
	base := strings.TrimSuffix(audioRef, filepath.Ext(audioRef))
	return fmt.Sprintf("%s_seg_%d.wav", base, idx)
}

type Pipeline struct {
	store                *Store
	speechKey            string
	region               string
	openAIEndpoint       string
	openAIKey            string
	whisperDeployment    string
	openAIDeployment     string
	openAIMiniDeployment string
	openAIVersion        string
	transcriptionVersion string
}

func NewPipeline(store *Store, speechKey, region, openAIEndpoint, openAIKey, whisperDeployment, openAIDeployment, openAIMiniDeployment, openAIVersion, transcriptionVersion string) *Pipeline {
	return &Pipeline{
		store:                store,
		speechKey:            speechKey,
		region:               region,
		openAIEndpoint:       openAIEndpoint,
		openAIKey:            openAIKey,
		whisperDeployment:    whisperDeployment,
		openAIDeployment:     openAIDeployment,
		openAIMiniDeployment: openAIMiniDeployment,
		openAIVersion:        openAIVersion,
		transcriptionVersion: transcriptionVersion,
	}
}

// Compute runs the oral exam processing pipeline on the provided audio reference without updating the store.
// It also returns suggested names and a usageCounts map with keys for the callback path.
func (p *Pipeline) Compute(audioRef string, speakersExpected int, excludedSegments []TimeSegment, teacherClerkID string) ([]Transcript, []SpeakerScore, []string, map[string]int, error) {
	tmpDir, err := os.MkdirTemp("", "compute-*")
	if err != nil {
		return nil, nil, nil, nil, fmt.Errorf("create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	// Step 0: Resolve audio to a local path
	audioPath := audioRef
	if BlobStorageEnabled() {
		ext := filepath.Ext(audioRef)
		if ext == "" {
			ext = ".bin"
		}
		audioPath = filepath.Join(tmpDir, "audio"+ext)
		log.Printf("[pipeline] Downloading audio blob %s...", audioRef)
		if err := DownloadFromBlob(audioRef, audioPath); err != nil {
			return nil, nil, nil, nil, fmt.Errorf("download audio: %w", err)
		}
	}

	// Step 1: Convert to WAV
	wavPath := audioPath
	if filepath.Ext(audioPath) != ".wav" {
		log.Printf("[pipeline] Converting %s to WAV...", audioPath)
		wavPath, err = convertToWav(audioPath)
		if err != nil {
			return nil, nil, nil, nil, fmt.Errorf("audio conversion failed: %w", err)
		}
	}

	// Step 1b: Silence teacher segments if provided
	if len(excludedSegments) > 0 {
		log.Printf("[pipeline] Silencing %d teacher segment(s)...", len(excludedSegments))
		wavPath, err = SilenceAudioSegments(wavPath, excludedSegments)
		if err != nil {
			return nil, nil, nil, nil, fmt.Errorf("silencing segments failed: %w", err)
		}
	}

	// Step 1c: Append teacher enrollment audio
	enrollmentThresholdMs := int64(0)
	if enrollmentPath, ok := GetEnrollmentPath(tmpDir, teacherClerkID); ok {
		log.Printf("[pipeline] Appending teacher enrollment audio for better diarization...")
		examDurMs, err := GetWavDurationMs(wavPath)
		if err != nil {
			log.Printf("[pipeline] Warning: could not get exam duration: %v", err)
		} else {
			const silenceGapMs = 500
			silencePath := wavPath[:len(wavPath)-4] + "_gap.wav"
			combinedPath := wavPath[:len(wavPath)-4] + "_combined.wav"
			if err := GenerateSilenceWav(silenceGapMs, silencePath); err != nil {
				log.Printf("[pipeline] Warning: could not generate silence gap: %v", err)
			} else if err := ConcatenateWavFiles([]string{wavPath, silencePath, enrollmentPath}, combinedPath); err != nil {
				log.Printf("[pipeline] Warning: could not append enrollment audio: %v", err)
				os.Remove(silencePath)
			} else {
				os.Remove(silencePath)
				enrollmentThresholdMs = examDurMs + silenceGapMs
				wavPath = combinedPath
				log.Printf("[pipeline] Combined audio ready: exam=%dms, enrollment starts at %dms", examDurMs, enrollmentThresholdMs)
			}
		}
	}

	// Step 2: Diarize + Transcribe
	log.Printf("[pipeline] Transcribing audio %s...", audioRef)
	transcripts, err := Transcribe(wavPath, p.speechKey, p.region, p.openAIEndpoint, p.openAIKey, p.whisperDeployment, p.transcriptionVersion)
	if err != nil {
		return nil, nil, nil, nil, fmt.Errorf("transcription failed: %w", err)
	}
	if len(transcripts) == 0 {
		return nil, nil, nil, nil, fmt.Errorf("no speech detected in audio")
	}
	uniqueSpeakerIDs := make(map[string]struct{})
	for _, t := range transcripts {
		uniqueSpeakerIDs[t.SpeakerID] = struct{}{}
	}
	var ids []string
	for id := range uniqueSpeakerIDs {
		ids = append(ids, id)
	}
	log.Printf("[pipeline] Unique speakers in audio: %v", ids)

	// Step 2b: Identify and strip teacher speaker
	if enrollmentThresholdMs > 0 {
		speakerEnrollTime := make(map[string]int64)
		for _, t := range transcripts {
			if t.OffsetMs >= enrollmentThresholdMs {
				speakerEnrollTime[t.SpeakerID] += t.DurationMs
			}
		}
		teacherID := ""
		var maxDur int64
		for id, dur := range speakerEnrollTime {
			if dur > maxDur {
				maxDur = dur
				teacherID = id
			}
		}

		var examOnly []Transcript
		for _, t := range transcripts {
			if t.OffsetMs < enrollmentThresholdMs {
				examOnly = append(examOnly, t)
			}
		}
		transcripts = examOnly

		if teacherID != "" {
			log.Printf("[pipeline] Teacher identified as speaker %s via enrollment audio", teacherID)
			var studentsOnly []Transcript
			for _, t := range transcripts {
				if t.SpeakerID != teacherID {
					studentsOnly = append(studentsOnly, t)
				}
			}
			if len(studentsOnly) == 0 {
				log.Printf("[pipeline] Warning: filtering speaker %s would remove all segments; skipping teacher filter", teacherID)
			} else {
				transcripts = studentsOnly
			}
		}
	}

	audioSeconds := 0
	if len(transcripts) > 0 {
		last := transcripts[len(transcripts)-1]
		audioSeconds = int((last.OffsetMs + last.DurationMs) / 1000)
	}
	reportUsage(teacherClerkID, "transcription", 0, 0, audioSeconds)

	// Step 3: Assess pronunciation per segment
	log.Printf("[pipeline] Assessing pronunciation for %d segments...", len(transcripts))
	speakerSegmentScores := make(map[string][]*SpeakerScore)
	speakerTranscripts := make(map[string][]*Transcript)

	for i := range transcripts {
		t := &transcripts[i]
		speakerTranscripts[t.SpeakerID] = append(speakerTranscripts[t.SpeakerID], t)
		score, err := p.assessSegment(wavPath, t)
		if err != nil {
			log.Printf("[pipeline] Warning: assessment failed for segment %d (speaker=%s): %v", i, t.SpeakerID, err)
			continue
		}
		markLowConfidenceWords(score.Words)
		t.Words = score.Words
		markLowConfidenceSegment(t, score)
		var spokenWords []string
		for _, w := range score.Words {
			spokenWords = append(spokenWords, w.Word)
		}
		if len(spokenWords) > 0 {
			observedText := strings.Join(spokenWords, " ")
			if strings.TrimSpace(t.RawText) == "" && !sameNormalizedTranscript(observedText, t.Text) {
				t.RawText = strings.TrimSpace(t.Text)
			}
			t.SpokenText = observedText
			t.Text = observedText
			t.LikelyIntendedText = deriveLikelyIntendedText(t.RawText, observedText)
		}
		speakerSegmentScores[t.SpeakerID] = append(speakerSegmentScores[t.SpeakerID], score)

		// Pre-extract segment to disk cache (local mode only) so the segment endpoint
		// can serve it instantly without running FFmpeg on every request.
		if !BlobStorageEnabled() {
			cachePath := segmentCachePath(audioRef, i)
			if _, err := os.Stat(cachePath); os.IsNotExist(err) {
				if err := ExtractAudioSegment(wavPath, t.OffsetMs, t.DurationMs, cachePath); err != nil {
					log.Printf("[pipeline] Warning: failed to cache segment %d: %v", i, err)
				}
			}
		}
	}

	// Step 3b: Language assessment via GPT-4o
	log.Printf("[pipeline] Running language assessment per speaker...")
	speakerContentScores := make(map[string]*LanguageScores)
	languageAssessmentCount := 0
	if p.openAIKey != "" {
		for speakerID, segs := range speakerTranscripts {
			var languageSegments []LanguageSegment
			for _, t := range segs {
				observed := teacherObservedText(t)
				if observed == "" {
					continue
				}
				languageSegments = append(languageSegments, LanguageSegment{
					Observed:       observed,
					LikelyIntended: strings.TrimSpace(t.LikelyIntendedText),
				})
			}
			if len(languageSegments) == 0 {
				continue
			}
			ls, err := AssessLanguage(p.openAIEndpoint, p.openAIKey, p.openAIDeployment, p.openAIVersion, languageSegments)
			languageAssessmentCount++
			reportUsage(teacherClerkID, "language_assessment", 0, 0, 0)
			if err != nil {
				log.Printf("[pipeline] Warning: language assessment failed for speaker %s: %v", speakerID, err)
				continue
			}
			// Map each grammar error's speaker-relative SegmentIndex to the global
			// transcript index so the frontend can scroll directly to the right bubble.
			for i := range ls.GrammarErrors {
				speakerSegIdx := ls.GrammarErrors[i].SegmentIndex
				if speakerSegIdx >= 0 && speakerSegIdx < len(segs) {
					target := segs[speakerSegIdx]
					for gi := range transcripts {
						if &transcripts[gi] == target {
							ls.GrammarErrors[i].SegmentIndex = gi
							break
						}
					}
				}
			}
			log.Printf("[pipeline] Language scores for %s: grammar=%.1f vocab=%.1f topic=%.1f", speakerID, ls.GrammarScore, ls.VocabularyScore, ls.TopicScore)
			speakerContentScores[speakerID] = ls
		}
	}

	// Step 4: Aggregate speaker scores
	var scores []SpeakerScore
	for speakerID, segScores := range speakerSegmentScores {
		agg := aggregateSpeakerScores(speakerID, segScores)
		if ls, ok := speakerContentScores[speakerID]; ok {
			agg.GrammarScore = ls.GrammarScore
			agg.VocabularyScore = ls.VocabularyScore
			agg.TopicScore = ls.TopicScore
			agg.GrammarErrors = ls.GrammarErrors
			agg.Feedback = ls.Feedback
		}
		scores = append(scores, agg)
	}

	// Step 5: Speaker naming is teacher-confirmed via audio snippets. We do not
	// auto-suggest names here because low-confidence guesses reduce teacher trust.
	var suggestedNames []string
	usageCounts := map[string]int{
		"transcription":       1,
		"language_assessment": languageAssessmentCount,
	}
	return transcripts, scores, suggestedNames, usageCounts, nil
}

func (p *Pipeline) Process(examID, audioRef, teacherClerkID string, speakersExpected int, excludedSegments []TimeSegment) {
	log.Printf("[pipeline] Starting processing for exam %s", examID)
	p.store.Update(examID, func(e *Exam) {
		e.Status = StatusProcessing
	})

	transcripts, scores, suggestedNames, _, err := p.Compute(audioRef, speakersExpected, excludedSegments, teacherClerkID)
	if err != nil {
		p.fail(examID, err.Error())
		return
	}

	p.store.Update(examID, func(e *Exam) {
		e.Transcripts = transcripts
		e.Scores = scores
		e.Status = StatusCompleted
		e.SuggestedNames = suggestedNames
	})
	log.Printf("[pipeline] Exam %s completed successfully", examID)
}

func (p *Pipeline) assessSegment(wavPath string, t *Transcript) (*SpeakerScore, error) {
	tmpDir, err := os.MkdirTemp("", "seg-*")
	if err != nil {
		return nil, fmt.Errorf("create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	segFile := filepath.Join(tmpDir, "seg.wav")
	if err := ExtractAudioSegment(wavPath, t.OffsetMs, t.DurationMs, segFile); err != nil {
		return nil, fmt.Errorf("extract segment: %w", err)
	}

	score, err := AssessPronunciation(segFile, p.speechKey, p.region, "")
	if err != nil {
		return nil, err
	}
	score.SpeakerID = t.SpeakerID
	return score, nil
}

func aggregateSpeakerScores(speakerID string, scores []*SpeakerScore) SpeakerScore {
	if len(scores) == 0 {
		return SpeakerScore{SpeakerID: speakerID}
	}
	var acc, flu, pros, comp, pron float64
	var allWords []WordScore
	for _, s := range scores {
		acc += s.AccuracyScore
		flu += s.FluencyScore
		pros += s.ProsodyScore
		comp += s.CompletenessScore
		pron += s.PronScore
		allWords = append(allWords, s.Words...)
	}
	n := float64(len(scores))
	return SpeakerScore{
		SpeakerID:         speakerID,
		AccuracyScore:     acc / n,
		FluencyScore:      flu / n,
		ProsodyScore:      pros / n,
		CompletenessScore: comp / n,
		PronScore:         pron / n,
		Words:             allWords,
	}
}

func (p *Pipeline) fail(examID, errMsg string) {
	log.Printf("[pipeline] Exam %s failed: %s", examID, errMsg)
	p.store.Update(examID, func(e *Exam) {
		e.Status = StatusFailed
		e.Error = errMsg
	})
}

func markLowConfidenceWords(words []WordScore) {
	for i := range words {
		word := &words[i]
		if word.Word == "" || word.ErrorType == "Omission" || word.ErrorType == "Insertion" {
			continue
		}

		veryLowAccuracy := word.AccuracyScore < 45
		severeMismatch := word.AccuracyScore < 60 && word.ErrorType != "" && word.ErrorType != "None"
		if !veryLowAccuracy && !severeMismatch {
			continue
		}

		word.RawWord = word.Word
		word.Word = "[unclear]"
		word.LowConfidence = true
		if severeMismatch {
			word.LowConfidenceReason = fmt.Sprintf("low confidence word match (%.0f%%, %s)", word.AccuracyScore, word.ErrorType)
		} else {
			word.LowConfidenceReason = fmt.Sprintf("low confidence word match (%.0f%%)", word.AccuracyScore)
		}
	}
}

func markLowConfidenceSegment(t *Transcript, score *SpeakerScore) {
	if t == nil || score == nil || len(score.Words) == 0 {
		return
	}

	lowConfidenceWords := 0
	pronunciationErrors := 0
	var totalAccuracy float64
	for _, word := range score.Words {
		totalAccuracy += word.AccuracyScore
		if word.LowConfidence {
			lowConfidenceWords++
		}
		if word.ErrorType != "" && word.ErrorType != "None" {
			pronunciationErrors++
		}
	}

	wordCount := len(score.Words)
	avgAccuracy := totalAccuracy / float64(wordCount)
	weakWordRatio := float64(lowConfidenceWords+pronunciationErrors) / float64(wordCount)

	if weakWordRatio >= 0.4 || avgAccuracy < 60 {
		t.LowConfidence = true
		t.LowConfidenceReason = fmt.Sprintf(
			"segment confidence low (%d/%d weak words, avg accuracy %.0f%%)",
			lowConfidenceWords+pronunciationErrors,
			wordCount,
			avgAccuracy,
		)
	}
}

func teacherObservedText(t *Transcript) string {
	if t == nil {
		return ""
	}
	if text := strings.TrimSpace(t.SpokenText); text != "" {
		return text
	}
	if text := strings.TrimSpace(t.Text); text != "" {
		return text
	}
	return strings.TrimSpace(t.RawText)
}

func deriveLikelyIntendedText(raw, observed string) string {
	raw = strings.TrimSpace(raw)
	observed = strings.TrimSpace(observed)
	if raw == "" || observed == "" {
		return ""
	}
	if sameNormalizedTranscript(raw, observed) {
		return ""
	}

	rawTokens := normalizedTokens(raw)
	observedTokens := normalizedTokens(observed)
	if len(rawTokens) == 0 || len(observedTokens) == 0 {
		return ""
	}

	shared := sharedTokenCount(rawTokens, observedTokens)
	maxLen := len(rawTokens)
	if len(observedTokens) > maxLen {
		maxLen = len(observedTokens)
	}
	diffRatio := 1 - (float64(shared) / float64(maxLen))
	if strings.Contains(observed, "[unclear]") || diffRatio >= 0.25 || absInt(len(rawTokens)-len(observedTokens)) >= 2 {
		return raw
	}
	return ""
}

func sameNormalizedTranscript(a, b string) bool {
	ta := normalizedTokens(a)
	tb := normalizedTokens(b)
	if len(ta) != len(tb) {
		return false
	}
	for i := range ta {
		if ta[i] != tb[i] {
			return false
		}
	}
	return true
}

func normalizedTokens(s string) []string {
	fields := strings.Fields(strings.ToLower(s))
	out := make([]string, 0, len(fields))
	for _, field := range fields {
		token := strings.TrimFunc(field, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsNumber(r) && r != '\'' && r != '[' && r != ']'
		})
		if token == "" || token == "unclear" {
			continue
		}
		out = append(out, token)
	}
	return out
}

func sharedTokenCount(a, b []string) int {
	counts := make(map[string]int, len(a))
	for _, token := range a {
		counts[token]++
	}
	shared := 0
	for _, token := range b {
		if counts[token] > 0 {
			shared++
			counts[token]--
		}
	}
	return shared
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
