# Handling private traces

- Use the standalone HTML locally for sensitive runs. Loading the hosted page sends a normal page request to GitHub Pages. Local file selection, parsing, comparison and report generation run inside the current tab. The viewer includes its own fonts and scripts and has a content policy blocking network connections and external images. Following a link opens the linked site.
- Raw traces can contain screenshots, private labels, timing information and identifiers. The Playwright recorder defaults to no images. Opting into screenshots captures the viewport, including any visible secrets. Use a disposable browser context with synthetic data.
- The CLI writes new output files exclusively, with mode `0600` where supported. The default replay location is a fresh local temporary directory. The file persists after the viewer closes. Delete private replays after use. Never publish a raw replay or an HTML report from an untrusted source.
- Issue report exports rebuild the output from a small allowlist. Action types, status codes, numeric distances and durations may still reveal workflow patterns. Preview before sharing. No automatic posting or upload occurs.
- Open JSON or JSONL in a trusted viewer. File size is capped at 64 MiB, individual frame data URLs at 16 MiB, sessions at 2,000, events at 100,000 and steps at 25,000. Very large or highly compressed images can still consume significant resources. Use traces from trusted sources.
- Application checks are supplied by the recorder or upstream system. This tool does not authenticate trace contents or prove who produced an event.

Please report vulnerabilities privately through GitHub private vulnerability reporting when available. Avoid posting credentials, real log files or exploit details in a public issue.
