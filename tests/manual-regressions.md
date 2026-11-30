# Browser regression checks

Run against `scripts/preview-live.mjs`, which starts an isolated temporary database. Never create QA entries in the live unit's database. Configure a local QA unit, machine 3, and batch QA-001. These are test inputs, not production seeds.

1. Type QA-001 in capture, open Home, and return. The text must remain. Click Type instead; the text must still remain. Submit and explicitly confirm the batch.
2. Enter `Supplier changed and machine 3 stopped for minutes`. Duration must stay unknown and the app must ask for it. Enter `one hour`: review must show 60 minutes. Correct with `Pandrah nahi, pachaas minute`: the new review must show 50 minutes and retain the batch and machine. Save explicitly.
3. Start another observation and cancel its draft. Refresh history: the cancelled draft must not create another incident. Cancel recording must restore the text that existed before recording; navigation must not apply a transcript automatically.
4. Open the saved record in two tabs. Enter an explanation in A. Add a measurement in B. Save A's explanation: its stale version must be rejected; the UI must show the latest measurement and retain A's text. Retry only after reviewing the evidence.
5. Save the explanation as unverified. Confirm it remains unapproved. Approve separately; confirm status and server audit history change. An administrator's measurement must identify the administrator, not invent an engineer author.
6. Search machine 3: the record, supporting evidence, and match reasons must appear. Search NO-SUPPORT-XYZ: no generated matches, with insufficient verified history explained.
7. At a phone viewport, open navigation. Focus must enter the Close menu button; Shift+Tab wraps to Settings. Escape, Close menu, and the backdrop must dismiss it without selecting a different page. Focus returns to the navigation trigger. Check for horizontal overflow.
8. Test speech on the intended device. Permission denial, unavailable service, missing matching voice, and no speech must show recovery or typed input. Do not treat a mocked transcript as proof of real microphone recognition or voice quality.

Automated logic, authorization, persistence, retry, concurrency, paging, and speech-lifecycle checks: `npm test`. Build: `npm run build`.
