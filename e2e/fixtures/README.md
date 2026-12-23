# Voice audio fixtures

The original seven-goal WAVs describe a left-wing goal by number seven into the top left corner. The FLAC clips use synthetic voices and fictional players. The ambiguous commands specify a distance without identifying the scorer. Neither matcher should guess a player.

| File stem | English (en-us, 145 wpm) | Portuguese (pt-br, 135 wpm) |
| --- | --- | --- |
| saved | Seven shot saved | Número sete, remate defendido. |
| sub | Twelve for seven | Entra número doze, sai número sete. |
| suspension | Seven suspension served by nine | Número sete, exclusão cumprida por nove. |
| name | Alex yellow card | Alex, cartão amarelo. |
| ambiguous | Goal from seven meters | Gol de sete metros. |

To make equivalent clips in this directory, synthesize with eSpeak NG 1.52 and encode mono audio at 16 kHz. Use the phrases and speeds above for each language.

```sh
espeak-ng -v en-us -s 145 --stdout 'Seven shot saved' | ffmpeg -i pipe:0 -ar 16000 -compression_level 8 saved-en.flac
espeak-ng -v pt-br -s 135 --stdout 'Número sete, remate defendido.' | ffmpeg -i pipe:0 -ar 16000 -compression_level 8 saved-pt.flac
ffmpeg -f lavfi -i anullsrc=r=16000:cl=mono -t 2 -compression_level 8 silence.flac
```

Run `bun scripts/test-voice-audio.ts` from the repository root with an OpenAI key. This incurs charges. Check detected languages and complete draft semantics. Spelling, capitalization and number formatting may vary. Silence must produce an empty transcript.

## Difficult recordings

Run `bun scripts/test-voice-audio.ts --challenge` separately. These recordings measure robustness and can fail. The expected draft is based on what was spoken. Inspect the printed transcript alongside each result to distinguish recognition errors from matching errors. An ambiguous command passes when both matchers reject it, even if individual words were misheard.

The five Portuguese clips use the eSpeak NG `pt` voice at 145 words per minute. Follow the same encoding procedure as above and keep the following short phrases.

| File stem | Spoken command |
| --- | --- |
| saved | Sete remate defendido |
| sub | Entra doze sai sete |
| suspension | Sete exclusão cumprida por nove |
| name | Alex cartão amarelo |
| ambiguous | Golo de sete metros |

Use the following commands in this directory to reproduce the English variations.

```sh
ffmpeg -i saved-en.flac -af volume=0.1 -compression_level 8 challenge/quiet-en.flac
ffmpeg -i sub-en.flac -af atempo=1.35 -compression_level 8 challenge/fast-en.flac
ffmpeg -i name-en.flac -f lavfi -i anoisesrc=r=16000:c=pink:a=0.03:s=95 -filter_complex amix=duration=first:normalize=0 -compression_level 8 challenge/noisy-en.flac
ffmpeg -ss 0.06 -i suspension-en.flac -compression_level 8 challenge/clipped-en.flac
```
