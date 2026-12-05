package main

import (
	"reflect"
	"testing"
)

func TestAggregateSpeakerScores_Single(t *testing.T) {
	score := &SpeakerScore{
		SpeakerID:         "S1",
		AccuracyScore:     80,
		FluencyScore:      70,
		ProsodyScore:      60,
		CompletenessScore: 90,
		PronScore:         75,
	}

	got := aggregateSpeakerScores("S1", []*SpeakerScore{score})
	if !reflect.DeepEqual(*score, got) {
		t.Fatalf("expected %+v, got %+v", *score, got)
	}
}

func TestAggregateSpeakerScores_Multiple(t *testing.T) {
	scores := []*SpeakerScore{
		{AccuracyScore: 80, FluencyScore: 60},
		{AccuracyScore: 60, FluencyScore: 80},
	}

	got := aggregateSpeakerScores("S1", scores)
	if got.AccuracyScore != 70 || got.FluencyScore != 70 {
		t.Fatalf("unexpected averages: %+v", got)
	}
}

func TestAggregateSpeakerScores_Empty(t *testing.T) {
	got := aggregateSpeakerScores("S1", nil)
	if got.SpeakerID != "S1" {
		t.Fatalf("speaker ID mismatch: got %q", got.SpeakerID)
	}
	if got.AccuracyScore != 0 || got.FluencyScore != 0 || got.ProsodyScore != 0 || got.CompletenessScore != 0 || got.PronScore != 0 {
		t.Fatalf("expected zero scores, got %+v", got)
	}
	if len(got.Words) != 0 {
		t.Fatalf("expected no words, got %d", len(got.Words))
	}
}

func TestAggregateSpeakerScores_WordsConcat(t *testing.T) {
	scores := []*SpeakerScore{
		{Words: []WordScore{{Word: "hello"}}},
		{Words: []WordScore{{Word: "world"}}},
	}

	got := aggregateSpeakerScores("S1", scores)
	if len(got.Words) != 2 {
		t.Fatalf("expected 2 words, got %d", len(got.Words))
	}
	if got.Words[0].Word != "hello" || got.Words[1].Word != "world" {
		t.Fatalf("word order changed: %+v", got.Words)
	}
}
