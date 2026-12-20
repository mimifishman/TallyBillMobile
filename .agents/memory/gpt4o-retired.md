---
name: gpt-4o is retired on Replit
description: Replit's OpenAI integration stopped serving gpt-4o on 2026-12-17; never set it as a default model again
---

Since about 2026-12-17, Replit's OpenAI integration answers gpt-4o calls with a 400 "not supported" error. Translation now tries `gemini-3.5-flash:none,gpt-5.4:low` (#147). The scan fallback reader is now gpt-5.4 (#148). The second-opinion reader was already gpt-5.4.

**Why:** gpt-4o was the only translation model and the only scan fallback. When Replit dropped it, every Translate tap failed, and every scan failed whenever Gemini failed. Nothing alerted us; users found it.

**How to apply:** Do not use gpt-4o as a default for `OCR_MODEL`, `OCR_FALLBACK_MODEL`, `OCR_TRANSLATE_MODEL` or any eval script. Old notes and docs that name gpt-4o describe history. When a model call returns 400 "not supported", check whether Replit retired that model before debugging the prompt.
