# QA Lens

Local-first Chrome/Firefox browser QA assistant MVP.

## Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Choose **Load unpacked**
4. Select this repository folder

## Privacy

- Password and sensitive inputs are never stored as values.
- Query strings, URLs credentials, bearer tokens, and emails are redacted from network/console events.
- Data is stored only in Chrome local extension storage until export or clearing.
- Stop recording and clear the session after use.

## Notes

- Screenshot annotation is available in the side panel.
- Markdown export is implemented.
- ZIP export and Firefox packaging are planned next.
