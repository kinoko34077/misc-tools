# Morse Lab — v0.6 accepted product contract

Authority: user-completed 30-item questionnaire, 2026-12-14; [implementation and evidence #20](https://github.com/kinoko34077/misc-tools/issues/20). Existing explicitly fixed requirements are retained.

## Generation
- 01–04: retain 7,359 words provisionally, no difficulty restriction, word lengths 3–11; arbitrary character lengths 1–20.
- 05–07: uniform available length selection, no repeat until eligible vocabulary is exhausted. Prefer different initials, then dissimilar spelling whenever alternatives remain; no similarity rule may prevent exhaustion.
- 08–09: at least 200 unique fixed phrases, filtered by selected characters. Random characters are equiprobable across the entire selected pool.

## Answer and navigation
- 10–11: first nonempty attempt or explicit reveal unlocks next; wrong stays, clears entry and preserves native input focus. Positional matches show only matching letters; all other letters masked. Third wrong reveals full answer. Explicit reveal also shows full answer.
- 12–15: correct auto-advance default 300 ms, configurable; positive/negative color and text in signal region, no separate reserved space. Revealed and partial letters are aligned beneath their corresponding Morse tokens. Restore disclosed full solution on revisiting, but never automatically reveal merely because a question was solved. Audio-only partial feedback must not disclose unrequested Morse.
- 16–18: unique ultimately-correct questions divided by unique attempted/revealed questions; no double-counting. NFKC/case normalization, normalized whitespace; retain punctuation. Persist history, draft, score and draw cycle locally across reload.
- The existing arrows flank the question number. An unanswered frontier cannot be skipped, even by synthetic clicks. The same editable native answer field persists through grading and navigation.

## Audio
- 19–21: automatically play new and historical questions in audio/both modes only; historical navigation resumes saved incomplete position in Morse timing units, completed/no-position plays from beginning. Manual play restarts.
- 22–25: optional loop in settings, configurable waiting milliseconds, speed 1–100 WPM, standard Morse timing, existing mix/background priorities and actual browser limitations. Stop/navigation cancels pending repeat. No background keepalive without an explicit loop.

## Presentation and persistence
- 26–27: collapse question settings for active native keyboard. **Each individual setting group** has its heading above vertically arranged controls; groups are placed horizontally side by side, separated by subtle vertical divider lines. This is the question-settings panel, not the signal panel. Center/natural Morse wrapping with clear character and word separation is unchanged. No horizontal clipping.
- 2026-12-14 correction: output and character-type choices are icon-only with accessible names, mouse-hover and touch long-press explanations; long press must not activate the control. Format has only Auto and Short phrase/communication. Auto infers words from letters-only and arbitrary strings from any other nonempty type selection; incompatible phrase selection falls back to Auto. Random-length bounds are in the gear settings only, independently editable for words and arbitrary strings. The length selector remains in the question panel. At narrow mobile widths (including 320 CSS px), retain all five groups in the same horizontal band, compacting padding and labels without clipping.
- 28: sort reference by dictionary, code length or short/long structure; entries fill downward then into the adjacent column. Explicit measured multi-column letter layout uses viewport and available width; at least two columns when width permits, more as needed to reduce overflow. Numbers and punctuation appear in adjacent columns with aligned section tops, without subtab switching. Scroll only when available width and height cannot accommodate all legible entries. Acceptance checks actual coordinates, not CSS declarations or merely monotonic order.
- 29–30: question generation settings apply to next newly generated question. Persist all settings locally with validated versioned data. Existing theme, volume, mute and audio preference remain.
- Icon-only transport; accessible names; no redundant normal playback/completion messages.

## Derived implementation choices
- Three wrong attempts means automatic full disclosure; partial matches compare normalized positions (not edit-distance alignment).
- Default delay 300ms (0–3000), loop off, wait 500ms (0–10000). No initial audio autoplay on reload without a user gesture. Browser background/timer and local-storage capacity limits apply. No external transmission of history/settings.
- Current feature implementation, verification and deployment status is recorded on #20 and corrective #22; this document describes desired behavior, not a claim of completion.
