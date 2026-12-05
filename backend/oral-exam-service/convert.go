package main

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
)

// convertToWavAt converts any audio file to a WAV at an explicit output path.
func convertToWavAt(inputPath, outputPath string) error {
	cmd := exec.Command("ffmpeg", "-y", "-i", inputPath,
		"-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
		outputPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("ffmpeg: %w\n%s", err, out)
	}
	return nil
}

// GetWavDurationMs returns the duration of a WAV file in milliseconds.
func GetWavDurationMs(wavPath string) (int64, error) {
	out, err := exec.Command("ffprobe",
		"-v", "error",
		"-show_entries", "format=duration",
		"-of", "csv=p=0",
		wavPath).Output()
	if err != nil {
		return 0, fmt.Errorf("ffprobe: %w", err)
	}
	var secs float64
	fmt.Sscanf(strings.TrimSpace(string(out)), "%f", &secs)
	return int64(secs * 1000), nil
}

// GenerateSilenceWav creates a WAV file containing silence of the given duration.
func GenerateSilenceWav(durationMs int64, outputPath string) error {
	secs := fmt.Sprintf("%.3f", float64(durationMs)/1000)
	cmd := exec.Command("ffmpeg", "-y",
		"-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
		"-t", secs,
		"-acodec", "pcm_s16le",
		outputPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("ffmpeg silence: %w\n%s", err, out)
	}
	return nil
}


func convertToWav(inputPath string) (string, error) {
	wavPath := inputPath[:len(inputPath)-len(filepath.Ext(inputPath))] + "_converted.wav"
	cmd := exec.Command("ffmpeg", "-y", "-i", inputPath,
		"-ar", "16000", "-ac", "1", "-sample_fmt", "s16",
		wavPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return "", fmt.Errorf("ffmpeg: %w\n%s", err, out)
	}
	return wavPath, nil
}

// SilenceAudioSegments returns a new WAV with the given time segments muted.
// If segments is empty, returns inputPath unchanged.
func SilenceAudioSegments(inputPath string, segments []TimeSegment) (string, error) {
	if len(segments) == 0 {
		return inputPath, nil
	}
	outPath := inputPath[:len(inputPath)-len(filepath.Ext(inputPath))] + "_silenced.wav"

	parts := make([]string, len(segments))
	for i, seg := range segments {
		parts[i] = fmt.Sprintf("between(t,%.3f,%.3f)", float64(seg.StartMs)/1000, float64(seg.EndMs)/1000)
	}
	filter := fmt.Sprintf("volume=0:enable='%s'", strings.Join(parts, "+"))

	cmd := exec.Command("ffmpeg", "-y", "-i", inputPath, "-af", filter, outPath)
	if out, err := cmd.CombinedOutput(); err != nil {
		return "", fmt.Errorf("ffmpeg silence: %w\n%s", err, out)
	}
	return outPath, nil
}
