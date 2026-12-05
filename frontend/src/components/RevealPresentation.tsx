import { useEffect, type CSSProperties } from 'react'
import { Deck, Fragment, Slide, Stack } from '@revealjs/react'
import '/node_modules/reveal.js/dist/reveal.css'
import '/node_modules/reveal.js/dist/theme/black.css'
import type { ColorPalette, Presentation, Slide as SlideData, VocabItem } from '../types/presentation'

interface Props {
  presentation: Presentation
  palette: ColorPalette
  onClose: () => void
}

const hex = (value: string) => (value.startsWith('#') ? value : `#${value}`)

const toRgba = (value: string, alpha: number) => {
  const cleaned = hex(value).replace('#', '')
  const parsed = parseInt(cleaned, 16)
  const r = (parsed >> 16) & 255
  const g = (parsed >> 8) & 255
  const b = parsed & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const container: CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100%',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  textAlign: 'left',
  padding: '5vw',
  boxSizing: 'border-box',
}

const titleContent: CSSProperties = {
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
  alignItems: 'flex-start',
}

const labelStyle: CSSProperties = {
  textTransform: 'uppercase',
  letterSpacing: '0.4em',
  fontSize: '0.85rem',
  fontWeight: 600,
}

const detailsBox: CSSProperties = {
  borderRadius: '16px',
  padding: '16px',
  display: 'flex',
  alignItems: 'flex-start',
  gap: '10px',
  boxShadow: '0 20px 48px rgba(0,0,0,0.45)',
}

const accentPill: CSSProperties = {
  borderRadius: '999px',
  padding: '10px 20px',
  fontSize: '0.8rem',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.4em',
  border: '1px solid #fff',
}

const backgroundGradient = (base: string, accent: string) =>
  `linear-gradient(135deg, ${hex(base)} 0%, ${toRgba(accent, 0.3)} 100%)`

function TitleSlide({ slide, palette, presentationTitle }: { slide: SlideData; palette: ColorPalette; presentationTitle: string }) {
  const tagline = slide.subtitle || presentationTitle || 'AI-crafted learning'
  const heroCopy = slide.bullets?.[0] ?? slide.note ?? 'Modern teaching, reimagined'

  return (
    <Slide
      backgroundGradient={backgroundGradient(palette.slideBg, palette.accent3)}
      backgroundImage={slide.imageUrl || undefined}
      backgroundOpacity={0.15}
      backgroundColor={hex(palette.slideBg)}
      autoAnimate
      autoAnimateId="lesson-flow"
      autoAnimateDuration={0.6}
      notes={slide.speakerNotes}
    >
      <div style={{ ...container, justifyContent: 'center', alignItems: 'flex-start' }}>
        <div style={titleContent}>
          <p
            style={{
              ...labelStyle,
              color: hex(palette.accent2),
              margin: 0,
              letterSpacing: '0.5em',
            }}
          >
            {tagline}
          </p>
          <h1
            className="r-fit-text"
            data-id="main-title"
            style={{
              margin: 0,
              fontWeight: 900,
              fontSize: 'clamp(2.5rem, 8vw, 6rem)',
              color: hex(palette.accent1),
              textShadow: '0 25px 40px rgba(0,0,0,0.4)',
            }}
          >
            {slide.title}
          </h1>
          {heroCopy && (
            <Fragment animation="fade-up">
              <p
                style={{
                  margin: 0,
                  color: hex(palette.textBody),
                  fontSize: '1.15rem',
                  maxWidth: '780px',
                }}
              >
                {heroCopy}
              </p>
            </Fragment>
          )}
          <Fragment animation="fade-up">
            <div
              style={{
                ...accentPill,
                borderColor: hex(palette.accent3),
                color: hex(palette.textBody),
                background: toRgba(palette.accent3, 0.2),
                width: 'max-content',
              }}
            >
              ClassForge AI • {palette.name}
            </div>
          </Fragment>
        </div>
      </div>
    </Slide>
  )
}

function VocabularyStack({ slide, palette, index }: { slide: SlideData; palette: ColorPalette; index: number }) {
  const vocabList: VocabItem[] = slide.vocabulary ?? []
  if (!vocabList.length) return null

  const headerGradient = `linear-gradient(140deg, ${hex(palette.accent3)} 0%, ${toRgba(palette.accent2, 0.65)} 100%)`

  return (
    <Stack key={`vocab-stack-${index}`}>
      <Slide
        backgroundGradient={headerGradient}
        backgroundColor={hex(palette.slideBg)}
        autoAnimate
        autoAnimateId="lesson-flow"
        autoAnimateDuration={0.6}
        notes={slide.speakerNotes}
      >
        <div style={{ ...container, justifyContent: 'center', alignItems: 'flex-start', gap: '18px' }}>
          <p style={{ ...labelStyle, color: hex(palette.accent2), margin: 0 }}>Vocabulary</p>
          <h2
            style={{
              margin: 0,
              fontSize: 'clamp(2rem, 4vw, 3rem)',
              fontWeight: 700,
              color: '#fff',
            }}
          >
            {slide.title}
          </h2>
          <span style={{ color: hex(palette.textBody), fontSize: '1rem', fontWeight: 600 }}>
            {vocabList.length} words to explore
          </span>
        </div>
      </Slide>
      {vocabList.map((vocab, vocabIndex) => (
        <Slide
          backgroundGradient={`linear-gradient(160deg, ${hex(palette.cardBg)} 0%, ${hex(palette.slideBg)} 100%)`}
          backgroundImage={vocab.imageUrl || undefined}
          backgroundOpacity={0.25}
          backgroundColor={hex(palette.slideBg)}
          autoAnimate
          autoAnimateId="lesson-flow"
          autoAnimateDuration={0.6}
          notes={slide.speakerNotes}
          key={`vocab-${vocabIndex}`}
        >
          <div
            style={{
              ...container,
              justifyContent: 'center',
              alignItems: 'flex-start',
              position: 'relative',
              gap: '14px',
            }}
          >
            <div style={{ width: '100%', maxWidth: '820px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h2
                className="r-fit-text"
                data-id="vocab-word"
                style={{
                  margin: 0,
                  fontSize: 'clamp(2.2rem, 6vw, 5rem)',
                  color: hex(palette.accent1),
                  fontWeight: 800,
                }}
              >
                {vocab.word}
              </h2>
              <Fragment animation="fade-up">
                <p style={{ margin: 0, color: hex(palette.textBody), fontSize: '1.35rem', lineHeight: 1.5 }}>
                  {vocab.definition}
                </p>
              </Fragment>
              <Fragment animation="fade-up">
                <p style={{ margin: 0, color: hex(palette.textSub), fontStyle: 'italic', fontSize: '1.05rem' }}>
                  “{vocab.example}”
                </p>
              </Fragment>
            </div>
            {vocab.imageUrl && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '30px',
                  right: '30px',
                  borderRadius: '18px',
                  overflow: 'hidden',
                  width: '140px',
                  height: '140px',
                  border: `2px solid ${hex(palette.cardBorder)}`,
                  boxShadow: '0 20px 40px rgba(0,0,0,0.45)',
                }}
              >
                <img
                  src={vocab.imageUrl}
                  alt={vocab.word}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            )}
          </div>
        </Slide>
      ))}
    </Stack>
  )
}

function ContentSlide({ slide, palette, index }: { slide: SlideData; palette: ColorPalette; index: number }) {
  const examples = slide.examples ?? []
  const exercises = slide.exercise ?? []
  const bullets = slide.bullets ?? []
  const backgroundImage = slide.contentImageUrl || slide.imageUrl

  return (
    <Slide
      backgroundGradient={backgroundGradient(palette.slideBg, palette.accent3)}
      backgroundImage={backgroundImage || undefined}
      backgroundOpacity={0.12}
      backgroundColor={hex(palette.slideBg)}
      autoAnimate
      autoAnimateId="lesson-flow"
      autoAnimateDuration={0.6}
      notes={slide.speakerNotes}
    >
      <div
        style={{
          ...container,
          flexDirection: 'column',
          gap: '20px',
          justifyContent: 'flex-start',
        }}
      >
        {slide.subtitle && (
          <p
            style={{
              ...labelStyle,
              color: hex(palette.accent2),
              margin: 0,
              letterSpacing: '0.6em',
            }}
          >
            {slide.subtitle}
          </p>
        )}
        <div style={{ width: '100%', maxWidth: '860px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2
            data-id={`slide-title-${index}`}
            style={{
              margin: 0,
              fontSize: 'clamp(2rem, 5vw, 3.5rem)',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            {slide.title}
          </h2>
          <div
            style={{
              width: '90px',
              height: '4px',
              borderRadius: '999px',
              background: hex(palette.accent3),
            }}
          />
        </div>
        {slide.note && (
          <Fragment animation="fade-up">
            <div
              style={{
                ...detailsBox,
                background: toRgba(palette.ruleBg, 0.65),
                border: `1px solid ${hex(palette.ruleIcon)}`,
                color: hex(palette.ruleText),
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>✨</span>
              <p style={{ margin: 0, lineHeight: 1.5 }}>{slide.note}</p>
            </div>
          </Fragment>
        )}
        {examples.map((example, exampleIndex) => (
          <Fragment key={`example-${index}-${exampleIndex}`} animation="fade-up">
            <div
              style={{
                display: 'flex',
                gap: '16px',
                alignItems: 'flex-start',
              }}
            >
              <div
                style={{
                  minWidth: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: hex(palette.accent2),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '1rem',
                }}
              >
                {exampleIndex + 1}
              </div>
              <p
                style={{
                  margin: 0,
                  color: hex(palette.textSub),
                  fontStyle: 'italic',
                  fontSize: '1.1rem',
                  lineHeight: 1.6,
                }}
              >
                {example}
              </p>
            </div>
          </Fragment>
        ))}
        {exercises.map((exercise, exerciseIndex) => (
          <Fragment key={`exercise-${index}-${exerciseIndex}`} animation="fade-up">
            <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
              <div
                style={{
                  width: '28px',
                  minHeight: '28px',
                  borderRadius: '6px',
                  background: hex(palette.accent3),
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                }}
              >
                ✦
              </div>
              <p style={{ margin: 0, color: '#fff', lineHeight: 1.6 }}>{exercise}</p>
            </div>
          </Fragment>
        ))}
        {bullets.map((bullet, bulletIndex) => (
          <Fragment key={`bullet-${index}-${bulletIndex}`} animation="fade-up">
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
              <span style={{ color: hex(palette.accent1), fontSize: '1.25rem', lineHeight: 1.3 }}>▸</span>
              <p style={{ margin: 0, color: '#fff', lineHeight: 1.6 }}>{bullet}</p>
            </div>
          </Fragment>
        ))}
      </div>
    </Slide>
  )
}

export function RevealPresentation({ presentation, palette, onClose }: Props) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  if (!presentation.slides.length) {
    return null
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', zIndex: 9999 }}>
      <button
        onClick={onClose}
        title="Exit presentation (Esc)"
        aria-label="Close presentation"
        style={{
          position: 'fixed',
          top: 16,
          right: 16,
          zIndex: 10010,
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: 'none',
          background: 'rgba(0,0,0,0.65)',
          color: '#fff',
          fontSize: '1.2rem',
          cursor: 'pointer',
          boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
          transition: 'transform 0.2s ease, background 0.2s ease',
        }}
        onMouseOver={event => {
          event.currentTarget.style.transform = 'scale(1.1)'
          event.currentTarget.style.background = 'rgba(0,0,0,0.8)'
        }}
        onMouseOut={event => {
          event.currentTarget.style.transform = 'scale(1)'
          event.currentTarget.style.background = 'rgba(0,0,0,0.65)'
        }}
      >
        ✕
      </button>
      <Deck
        config={{
          width: 1280,
          height: 720,
          transition: 'slide',
          backgroundTransition: 'fade',
          hash: false,
          controls: true,
          progress: true,
          center: true,
          autoAnimateEasing: 'cubic-bezier(0.26,0.86,0.44,0.985)',
          autoAnimateDuration: 0.6,
        }}
        style={{ width: '100%', height: '100%' }}
      >
        {presentation.slides.map((slide, index) => {
          const isTitle = index === 0
          const isVocab = (slide.vocabulary?.length ?? 0) > 0

          if (isTitle) {
            return <TitleSlide slide={slide} palette={palette} presentationTitle={presentation.title} key="title-slide" />
          }

          if (isVocab) {
            return <VocabularyStack slide={slide} palette={palette} index={index} key={`vocab-${index}`} />
          }

          return <ContentSlide slide={slide} palette={palette} index={index} key={`content-${index}`} />
        })}
      </Deck>
    </div>
  )
}
