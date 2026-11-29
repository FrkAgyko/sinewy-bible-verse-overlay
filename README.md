# OBS Bible Verse Plugin

Display Scripture in an OBS scene from a dock inside OBS Studio. Look up a reference, review or edit the verse, and choose when it appears. The plugin runs from two local HTML pages. Lookups need internet access to [Bolls Bible](https://github.com/Bolls-Bible/bain/blob/master/docs/API.md).

## Screenshots

![Bible Verse dock and Sacred Light scripture overlay in OBS](screenshots/obs-live.png)

![Bible Verse control panel with scripture search, verse editing, and stream controls](screenshots/control-panel.png)

## Install in OBS

Use a recent release of [OBS Studio](https://obsproject.com/download) with **Custom Browser Docks** and **Browser Source** available.

1. Download this repository as a ZIP, extract it, and move the folder somewhere permanent. Keep `index.html`, `overlay.html`, and the `assets` directory together.
2. In OBS, open **Docks → Custom Browser Docks**. Name the dock **Bible Verse** and enter the OBS local URL for `index.html`.
3. In your scene, add a **Browser** source, tick **Local file**, and choose the matching `overlay.html`. Set the Width and Height to your OBS base canvas dimensions, such as `1920 × 1080`. Leave **Shutdown source when not visible** and **Refresh browser when scene becomes active** off.
4. Wait for **Overlay ready** in the dock. Type a few words in **Verse Text**, click **Show**, and inspect the OBS preview. Then use **Hide** to verify the source becomes fully transparent.

| OS | Example URL for the dock |
|---|---|
| Windows | `http://absolute/C:/Users/YourName/Documents/Bible%20Verse/index.html` |
| macOS | `http://absolute//Users/YourName/Documents/Bible%20Verse/index.html` |

Replace the example directories with your actual path. Use forward slashes, remove surrounding quotes from copied paths, and encode spaces as `%20`, `#` as `%23`, and literal percent signs as `%25`. Keep the two slashes before `Users` on macOS. This address is handled locally by OBS. OBS loads the Browser Source’s **Local file** under the same origin. Both pages must come from the same folder. [OBS local-file behaviour](https://github.com/obsproject/obs-studio/issues/6202)

If upgrading from a `file://` dock, replace its URL and reselect display settings, translation, and any custom image once. The old address used different browser storage.

Use one dock per installed folder. In other scenes, add the same Browser Source with **Add Existing** or **Paste (Reference)**. A Scene Collection saves scenes and sources together, and you still add the overlay to each desired scene.

### If the dock stays disconnected

Verify the dock’s address and the selected overlay file. Make sure the source is visible and its scene is open in OBS. The connection label confirms that an overlay page replied. Use the OBS preview and Program view to confirm what viewers see.

If your OBS build doesn’t support the `http://absolute/` dock address, you can serve the extracted folder only to your computer. With Python 3 installed, run one of the following commands from that folder and keep the terminal open during the service.

- Windows: `py -3 -m http.server 8765 --bind 127.0.0.1`
- macOS: `python3 -m http.server 8765 --bind 127.0.0.1`

Use `http://127.0.0.1:8765/index.html` for the dock and `http://127.0.0.1:8765/overlay.html` for the Browser Source with **Local file** unticked. Use the same host and port for both.

## During a service

- Choose a language and Bible edition. Look up a reference such as `John 3:16`, `Ps 23:1–3`, or `1 Cor 13:4`. Ranges stay within one chapter.
- Choose a book, then type the chapter number. Focus moves to the verse picker once that chapter loads. Type a verse number to load it into **Verse text**. Both pickers confirm the number after a short pause. Press **Enter** to confirm immediately, or use the dropdown lists.
- **Scripture Search** updates the results as you type after two characters. Press **Enter** or click **Search** to run it immediately. **Random** chooses a book and chapter from the selected category, then picks from the verses in that chapter.
- With **Auto Show** off, Lookup, Random, and Search prepare a draft. Click **Show** when it’s ready. **Previous** and **Next** update the Scripture already on air immediately. When working from a draft with Auto Show off, they prepare the new verse for Show. Turning on Auto Show publishes the next successful selection. **Hide** immediately removes the live verse and keeps your draft. **Clear** removes both. Opening the dock starts with a clear overlay. A refreshed Browser Source receives the active dock’s current state.
- To show a manually entered passage, type or paste the verse into **Verse text** and optionally enter its reference. If you change the reference after a lookup, look up the new passage or enter its text before showing it. Use **−** and **+** to adjust the editor text size. Long passages expand the editor while the stream controls stay visible. Set the stream’s font size separately in **Display settings**.
- Use the arrow keys outside the dock’s controls to go to the previous or next verse. Press **Esc** to close an open picker or hide the overlay. Press **Ctrl/⌘ + Enter** in the verse editor to Show.
- If Bolls is unavailable, manually entered verses still work through the local connection. Google Fonts need internet access on first use. The overlay uses a local fallback font when the selected remote font is unavailable.

### Appearance

**Display Settings** starts collapsed each time the dock opens. Expand it to adjust the theme, font, size, position, entry animation, or background opacity. Style changes apply to the verse already showing. The dock flags passages that need very small text and reports when a passage cannot fit the canvas. Shorten the passage or display it in smaller sections.

- **Classic Gold**, **Clean White**, and **Dark Minimal** use a coloured verse card.
- **Sacred Light** fills the verse card with the bundled artwork. The rest of the canvas stays transparent. Background opacity adjusts the artwork without fading the text.
- **Custom** supports colours, an optional fullscreen image, and a **Show card overlay on background** switch. In image mode the slider controls the image, and the optional card provides a semi-transparent backing behind the text. Images up to 20 MB are resized before use.

## Bible editions, rights, and privacy

The dock lists **47 editions in nine languages** from Bolls. An API listing establishes technical availability. To use an edition on a livestream or in a recording, check the relevant edition, territory, distribution and publisher terms. Use **Translation credit** to save the wording for that edition and add it to the verse when you click Show. If the rights holder asks for a credit in a particular place, include it there as well.

- **NIV and other Biblica editions.** Review the quotation limits, restrictions and acknowledgement requirements for your use. [Biblica permissions](https://www.biblica.com/permissions/)
- **ESV.** Review Crossway’s applicable format rules and required copyright notice. [Crossway permissions](https://www.crossway.org/permissions/)
- **King James Version.** For UK use, review the rules administered by the Crown’s patentee, Cambridge University Press. [Cambridge KJV rights notice](https://assets.cambridge.org/97805211/63347/copyright/9780521163347_copyright_info.pdf)
- **World English Bible.** Check the publisher’s edition list and usage terms, especially if you edit the wording. [World English Bible publisher](https://worldenglish.bible/)
- **NASB and Amplified.** Check the edition-specific notices for video, streaming and downloads. [Lockman Foundation permissions](https://www.lockman.org/permission-to-quote-copyright-trademark-information/)
- **NLT and The Message.** Check the publisher guidance for the intended format. NavPress provides a permission request for online or audio productions that use The Message. [Tyndale permissions](https://www.tyndale.com/permissions) · [NavPress permissions](https://www.navpress.com/permissions)
- **NKJV, CSB and NET.** The respective rights holders publish guidance for quotation and distribution. [Thomas Nelson rights](https://www.thomasnelson.com/about-us/subsidiary-rights/) · [Holman CSB notice](https://csbible.com/wp-content/uploads/2018/03/CSB_Pew_Bible_2nd_Printing.pdf) · [Bible.org copyright and trademark information](https://bible.org/article/trademark-and-copyright-information)
- **Berean Standard Bible.** The publisher has dedicated its text to the public domain and provides a suggested attribution. [Berean Bible terms](https://berean.bible/terms.htm)
- **Other editions.** Find the edition in the [Bolls catalog](https://bolls.life/static/bolls/app/views/languages.json), then confirm terms with the edition’s rights holder.

The plugin sends the selected edition, passage coordinates, and any Scripture Search text to Bolls. It requests selected remote fonts from Google Fonts. Manual verse text, saved credits, and uploaded backgrounds stay on the computer. The [MIT licence](LICENSE) covers the plugin code. Scripture, translations, and other third-party material are governed by their own terms.

## Verify a release

Run `npm ci --ignore-scripts && npm test` with Node 22. The automated checks exercise the dock and overlay pages and use local fixtures for API success and failure. GitHub Actions runs the suite on Linux, macOS, and Windows.

Before distributing a release, use a fresh OBS scene collection on Windows and macOS and check these cases in the OBS preview:

- Follow the ZIP install instructions. Confirm **Overlay ready**, then Show, Hide and Clear with a manual verse.
- Close and reopen the dock while a verse is displayed. Confirm the overlay clears. Refresh the Browser Source with the dock open and confirm it restores the current state.
- Move between two scenes referencing the same source. Test Show immediately after Hide, and Clear during a pending lookup.
- With Auto Show off, verify that Previous and Next update Scripture already on air and prepare a draft after Hide. Check a chapter boundary, a long passage, the editor size buttons, Arabic text, and background image controls.
- Disconnect the network and confirm a lookup fails visibly while manual entry and local display still work.

## Support

Report bugs or suggest a feature through [GitHub Issues](https://github.com/FrkAgyko/sinewy-bible-verse-overlay/issues). You can also [support the project on Ko-fi](https://ko-fi.com/sinewytech).
