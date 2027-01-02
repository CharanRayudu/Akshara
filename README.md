# Akshara for Windows x64

[Download the offline Windows installer](https://github.com/CharanRayudu/Akshara/releases/latest/download/Akshara-Setup-x64.exe)

Run the installer and launch Akshara from Start. The build is self-signed. Windows may report an unknown publisher. No separate runtime downloads are needed.

For a developer build, double-click Akshara.exe or drop a PMD file onto it. Keep WebView2Loader.dll and the ucrt64 directory alongside the executable. Windows x64 and Microsoft Edge WebView2 Runtime are required. The Rust desktop application uses WebView2 to display the bundled HTML/JavaScript editor and a C++ libpagemaker helper for imports. It runs locally without Python, a browser tab or a web server. Use trusted files only.

## Live Telugu dictation (Windows desktop)

Choose a Telugu Anu 6 keyboard and typeface, click inside a text frame and press **F8**. Allow microphone access when prompted. Speak when the button reads **Stop**. Blue words are a live estimate and may change. Pause briefly or press **F8** again to insert editable text. **Esc** discards unfinished speech. Finish before typing or moving the caret, since changing the insertion point cancels pending speech. Ctrl+S finalizes dictation before saving.

Koyal Telugu FP32 runs locally in memory. Akshara does not upload or save microphone audio. Recognition, punctuation and numbers can be inaccurate. Check the result before printing. For native PMD text, use a Telugu Anu face such as AnupamaThin. PageMaker needs the matching Windows font. Akshara's private fonts are available only inside Akshara.

### Spoken commands in 0.8.5

Anu 6 Apple and AnupamaThin are selected on a fresh launch with the bundled fonts. In the desktop Script manager, **Spoken commands** starts enabled. Clear it before F8 for literal dictation. Your preference stays on this device.

| Say | Result |
| --- | --- |
| కొత్త లైన్, కొత్త పేరా | Line break, blank line |
| కామా, ఫుల్ స్టాప్, రెండు చుక్కలు, ప్రశ్నార్థకం | Comma, period, colon, question mark |
| బ్రాకెట్ ఓపెన్, బ్రాకెట్ క్లోజ్ | Opening and closing parentheses |
| స్లాష్, డాష్, ట్యాబ్ | Slash, hyphen, tab |

With commands on, an unlinked text frame remembers the current F8 session across pauses. In linked frames, say each command and number together. Latin letters in Anu text use separate Arial runs.

| Dictate | Formatted text |
| --- | --- |
| దస్తావేజు నంబర్ 5,789 బై 1998 | దస్తావేజు నంబర్ 5789/1998 |
| సర్వే నంబరు 247 బై 3 ఏ | సర్వే నంబరు 247/3A |
| డోర్ నంబరు అంకెలుగా ఒకటి సున్నా డాష్ ఒకటి నాలుగు డాష్ రెండు సున్నా మూడు | డోర్ నంబరు 10-14-203 |
| అంకెలలో నలభై తొమ్మిది లక్షల అరవై నాలుగు వేల రూపాయలు | అంకెలలో 49,64,000 రూపాయలు |
| అక్షరాలా 49,64,000 రూపాయలు | అక్షరాలా నలభై తొమ్మిది లక్షల అరవై నాలుగు వేల రూపాయలు |

Use whole rupees below 100 crore. Say the amount twice for digits and words, using the two cues above. Check both versions against your source. Commands can match ordinary words. The formatter also joins some split legal terms and interprets a period before a four-digit year in a labelled document number as a slash. It cannot recover missing speech. Review names, number groups and suffixes before saving, especially when the status bar flags a possible ambiguity.

Use **Type → Fix Telugu ర ఒత్తు** or **Type → Fix Telugu క్ష** on selected text to update older Anu forms. With a collapsed caret the command applies to the whole frame. Use Ctrl+Z to undo.

### Voice build resources

Place these files in the ignored voice/ directory at the project root. The installer copies them beside the executable under voice/. Run voice-assets.ps1 to verify the pinned SHA-256 hashes.

* [Adalat AI Koyal Telugu FP32](https://huggingface.co/adalat-ai/koyal-te-120m-1.0-onnx) — encoder-model.onnx, decoder_joint-model.onnx and vocab.txt.
* onnx-asr 0.13.0 — onnx_asr/preprocessors/data/nemo80.onnx and its MIT license as asr-license.txt.
* Windows x64 onnxruntime 1.32.0 — onnxruntime/capi/onnxruntime.dll, ThirdPartyNotices.txt and its license as runtime-license.txt.

See Voice-Notices.txt. The installer also bundles the Microsoft Visual C++ x64 redistributable. To replay a test, run `python test_voice.py target/release/akshara.exe sample.wav` with a local 16 kHz mono PCM16 recording of about six seconds containing Telugu speech and a final consonant, for example ఏం చేస్తున్నావు? రేపు మనం హైదరాబాద్ వెళ్దాం. No user recordings are distributed.

## Pictures and masks

Shift-select a placed picture and an overlapping rectangle, ellipse or polygon. Choose **Element → Mask**. Select the unlocked, ungrouped picture and choose **Element → Rotate Mask** to set the outline's angle on the page without rotating the picture. Unmask restores the outline as a separate object.

To draw a custom mask, connect matching foreground line segments into one
closed loop. Shift-select the lines and one placed image, then choose
**Element → Mask**. Use up to 200 segments with matching stroke settings.
Akshara turns the loop into one polygon. Open polygon paths close across
their endpoints. Rounded rectangles become editable polygons with short
straight segments along the corners. Unmask keeps that polygon. Use Undo
to restore the original lines or rounded rectangle. Multiple loops, holes
and branched paths are unsupported.

For a linked TIFF, put the original beside the PMD or in a **Links** or **Images** subfolder and reopen the PMD. Akshara checks the filename, size, dimensions and visual similarity to the preview. If the match is missing or ambiguous, it keeps the preview. Use **Links Manager → Locate original TIFF** to choose a file manually. Akshara preserves the link stored by PageMaker. It does not search the whole drive or rewrite the original path.

TIFF support covers strips and tiles in unsigned grayscale, indexed, RGB and CMYK images under 2.1 megapixels with raw, PackBits, LZW or Deflate compression. Automatic lookup checks up to 128 candidates and 64 MiB per publication, with an 8 MiB per-file limit. Alpha channels and ICC color matching remain unsupported. Imported EMF drawings can be moved, sized and rotated as a unit. Some EMF commands, including text and embedded bitmaps, may be missing from the preview. Check the print output before production.

## Single-file Windows installer

Share only Release/Akshara-Setup-x64.exe. Setup targets x64 Windows 10 version 2004 and later or Windows 11. It installs under the current user's LocalAppData, creates Desktop and Start menu shortcuts, registers Open With for .pmd, and checks WebView2. Setup includes the Microsoft offline runtime installer, converter libraries, 105 licensed Anu fonts and 14 key tables. The old ZIP is a separate build without Anu resources. See packaging/QuickStart.txt for offline and optional language support.

To build this installer from the workspace run build-installer.ps1 with the local Rust toolchain, Inno Setup 6.7.4, prepared PMD binaries and licensed resources present. The script checks the Microsoft signature and includes the standalone WebView2 installer. The distribution EXE needs a code-signing certificate to display a verified publisher.

## Zoom and navigation

Use Ctrl + Plus or Ctrl + Equals to zoom in and Ctrl + Minus to zoom out. The number pad works too. Ctrl + 0 fits the page. Ctrl + 1 shows actual size. Pinch or use Ctrl + wheel over the page or pasteboard. Two-finger scrolling pans. Click with the magnifier to zoom in, or Alt-click to zoom out. Use Page Up, Page Down and Ctrl + G to navigate.

## Drawing and small type

Choose Line and drag, or click the start and end in sequence. The status bar
shows length in points and angle in degrees. A green marker indicates a nearby
endpoint. Hold Alt to skip snapping. Use Constrained Line or hold Shift for
45-degree steps. Escape cancels a preview. Use Pointer to drag either endpoint
around the other, or drag the stroke to move it. Ctrl+C and Ctrl+V copy its
color, thickness and pattern. Native PMD export supports solid, dashed and dotted strokes.

New rectangles and ellipses have a transparent interior and a black outline.
Select the outline to move it. Drag any of the four ellipse handles to change
one dimension. Hold Shift while drawing or resizing for a circle. Clicking
inside a hollow shape reaches the objects underneath it.

In the control palette or Type → Type Style, choose Superscript (x²) or
Subscript (x₂) for selected characters. Repeat the command to reset them.
For instance, select only the 2 in (A+B)2 or only th in 12th December.
Select 11/2 or 5 1/2 and press ½ to raise the numerator and lower the
denominator. The digits and slash stay editable, and the whole number stays
on the baseline. This formats the text without changing its numeric value.
Rebuild the bundled converter with build.ps1 when building from source.

## Reusable pages

Design a page, optionally typing {{page}} in a text frame. Choose Layout → Save Page as Master. On another page choose Layout → Apply Master Pages and set the range. Choose None to remove a master. Master artwork appears behind local frames. Use Copy Master Guides to copy the margins and guides separately. To update a master, save the edited design under the same name. The original design page is still a normal printable page. Remove it if it was only a template.

## First publication

1. Start with a blank page, or choose File → Open sample cover. Choose page size before placing objects. The plus button adds a blank page.
2. Choose Text and select a keyboard. Use an English US system layout for the built-in maps. Type **suaixi** in Apple or **lzngig** in DOE to produce **తెలుగు**. Use the keyboard guide for Shift combinations. Choose System keyboard for Windows IMEs, including other languages. Set direction per frame.
3. Choose the arrow to move objects on or off the page. Choose T to draw a text frame or edit existing text. The blue cross moves a frame, and its lower handle resizes it. Only the part inside the page prints. Coordinates and sizes are in points. Text that exceeds the frame is clipped. Check every page before printing.
4. Save and Save As write .pmd files. Local fonts added via + Font are session-only. Load them again on another launch. Print / PDF uses the WebView2 print dialog. Check paper size, background graphics and margins.
5. Open sample.pmd for a real import example. Use Save As if you want to keep a separate copy.

## Anu 6 on this computer

The editor reads fonts and key tables from `Telugu typing/AnuSM` beside Start.cmd. Keep this folder in place. When moving the ZIP, supply your local AnuSM folder at the same relative location. No driver, Anu executable or system font installation is required. The ZIP excludes private documents and Anu assets.

Select **Anu 6 · Apple** or **Anu 6 · DOE Phonetic** before adding a new text frame. Choose the Anu family in the local font list. The Apple sequence **suaixi** and DOE sequence **lzngig** produce తెలుగు. The separate Telugu layouts at the top of the list are Unicode. Choose a keyboard at the caret to mix Unicode, English and legacy typing in one frame. The app remembers the legacy keyboard chosen for a font. Choose System keyboard for English. Switching fonts alone does not convert encodings. Legacy text uses private-use characters and needs the same fonts when reopened. PDF text extraction and search may be unreliable.

The editor reads four Telugu, four Kannada, five Tamil and one Hindi legacy key table when present. The numeric layouts and Modular and Roma are experimental. Confirm that you have the right fonts for each script. Loading a font does not establish script coverage. Extended combinations and full composition behavior are unverified. No background key capture is used.

## Paragraphs and pasteboard

Use the text tool and place the caret in a paragraph or select several paragraphs. Choose alignment in the palette or Type → Alignment. Enter starts a new paragraph. Automatically wrapped lines share the paragraph alignment. With the pointer tool, alignment applies to the whole frame.

The control palette X and Y fields track the pointer in ruler units. Leave the canvas to edit selected frame coordinates in points. Ctrl+Shift+0 shows the pasteboard. Imported shared pasteboard objects are visible across pages and excluded from printing.

## Multiple publications and indents

Open each file in the same window using File → Open. Tabs are numbered so you can distinguish two copies with the same name. Switch with Ctrl+Tab or Ctrl+Shift+Tab. Each tab keeps its own undo history. Use the pointer for whole frames and the text tool for selected characters. Ctrl+C and Ctrl+V work between tabs.

The red ticks track the pointer. The shaded ruler ranges mark the selected frame. Drag the upper triangle for the first line and the two lower triangles for the left and right indents. Ctrl+M and Ctrl+Shift+M adjust the left indent. The red × above the selection deletes the selected objects. Undo with Ctrl+Z.

## Workspace
Drag the blue Type grip to float the control palette. Double-click it or choose Window → Dock Control Palette to return it to the bottom. Layout → Margin Guides sets all four margins for the current page or the publication. Guides do not print. The optional resize setting adjusts the width of frames aligned to both side margins. Review text wrapping afterward.

Page Up and Page Down move between pages. Ctrl+G jumps to a page. Outside text, Ctrl+Home and Ctrl+End jump to the first and last pages. Inside text, they move to the beginning and end of the frame. Ctrl+A selects all text in the active frame. Ctrl+C, Ctrl+X and Ctrl+V retain character formatting within Akshara. External plain text uses the insertion point style.

The top menu, two-column toolbox, rulers, page controls, palettes and pasteboard follow the PageMaker 7 workspace. Drag from a ruler to create a guide. Use Layout for column guides. Draw a frame with a crossed shape, then double-click it to place a picture. Drag with Crop to reposition or use Element → Reset crop. This is not a complete reproduction. See the color separation and PMD instructions below.

## Compatibility and implementation plan

REA had no original application available. Its PE inspection confirmed the local x64 converter uses librevenge and librevenge-stream. No Adobe or Anu binaries were included.

- The modified libpagemaker collector returns text bytes, geometry and style runs separately from artwork. Import preserves mixed fonts and CR line breaks. Each paragraph has its own alignment. Text may be reduced to fit the source bounds. Select a frame to check its fit percentage. Select characters before applying font, size, color, bold, italic or underline. At a caret those settings apply to new typing. With a frame selected using the arrow they apply to the frame. Leading applies to the frame. Recognized independent graphics can be edited, including lines outside a detected table. Unrecognized graphics and table rules remain in the background. Akshara recognizes ruled columns and tabbed grids with unequal row heights, touching rule segments and horizontal merges when separators and fields agree. Newly exported matching grids with populated cells become separate native text frames. Existing PMD stories retain their original structure. Check every cell against the source before relying on an export.
- Verify layout, page order, blank pages, linked graphics and spelling against original prints. PMD creation has limits. PageMaker compatibility and automatic Unicode conversion are incomplete. The importer targets PageMaker 6–7 with a 128 MB and 30 second limit.
- Run python test_studio.py for the public fixture or python test_legacy.py with the two local test publications, Playwright, PyMuPDF and Chrome installed. Both private documents passed edit, save, reopen and PDF page count checks. The converter now reads split page directories with 17 and 41 pages. Pages 7 and 18 respectively have no page-local content. Treat exports as proofs.

## Building from the project workspace

The public repository excludes private publications, signing keys, Adobe software and licensed Anu files. For a Windows x64 build, install Rust with the x86_64-pc-windows-gnu target and MSYS2 UCRT64 GCC with windres. Put UCRT64 on PATH. Set CARGO_HOME to your Cargo directory. Install Boost and librevenge with headers, import libraries and runtime DLLs in the workspace ucrt64 directory, including their dependencies. The installer also expects their license files under ucrt64/share/licenses.

Extract the included libpagemaker-0.0.5.tar.xz into the root, preserving the tracked parser and collector (restore these files with git restore libpagemaker-0.0.5/src/lib/PMDCollector.cpp libpagemaker-0.0.5/src/lib/PMDParser.cpp libpagemaker-0.0.5/src/lib/PMDCollector.h after extraction on a clean checkout). Run .\build.ps1 to produce ucrt64/bin/pmd2svg.exe. Run .\build-rust.ps1 with the GNU toolchain active, then python test_tabs.py with Python Playwright and Chrome installed. The optional installer build requires the separately licensed resources listed in build-installer.ps1.

Close the Rust app before rebuilding. Run .\build-rust.ps1 in PowerShell. The project-local Rust GNU toolchain uses MSYS2 UCRT64 and the locked Cargo dependencies. To run tests, dot-source the build script to set the environment, then run cargo test --release -- --include-ignored with the original test publications present. The older Python editor remains available separately via python studio.py.

## Sources

- https://dev-www.libreoffice.org/src/libpagemaker-0.0.5.tar.xz (MPL, source included). Built with MSYS2 UCRT64 GCC, Boost 1.93 and librevenge 0.0.7. See build.ps1 in the source workspace.
- https://github.com/LibreOffice/core/tree/master/writerperfect/qa/unit/data/draw/libpagemaker/pass (shapes.pmd)
- https://github.com/google/fonts/tree/main/ofl/notoseriftelugu (OFL.txt)
- https://github.com/keymanapp/keyboards/tree/master/release/basic (Keyman-LICENSE.md, generated maps via keyboards.py)
- https://www.apt-browse.org/browse/ubuntu/trusty/main/all/m17n-contrib/1.1.14-1/file/usr/share/m17n/te-apple.mim (Apple key reference)
- https://www.anufonts.com/buyonline.html (vendor)

Stroke and fill
Select an object and choose Element > Stroke or Fill. Enter weight in points,
set a line pattern and choose a color. A zero weight hides the stroke.
Transparent removes a fill. Type > Character adjusts tracking, baseline,
kerning, strikethrough and capitalization for a selection or new typing.

Threaded stories
Select the first frame and choose Element > Link Text Frames. Pick a destination.
Layout > Autoflow can append pages when the final frame fills. Existing text
in the destination follows the source. Unlink Story keeps the current breaks.
Check overflow in the last frame. Flow adds at most 50 pages per operation.
On supported single-sided PMDs, deleting a page moves its linked text to the
next surviving frame or back to the preceding one. Review the remaining story
for overflow. Unlinked content on the deleted page is removed.

Grouping and alignment
Use the Pointer and Shift-click two or more objects. Element > Group (Ctrl+Alt+G)
keeps them together. Ungroup uses Ctrl+Alt+Shift+G. Element > Align Objects can
align edges or centers and distribute gaps relative to a selection, page or margins.
Use the Text tool to edit a single text frame within a group.

Text Wrap
Select a graphic and choose Element > Text Wrap. Choose a rectangular boundary,
a shape contour or a full-width jump. Choose which side holds text and set the
clearance in points. Uncheck **Same on all sides** to set independent left,
right, top and bottom clearances in 0.05 pt increments. For a custom boundary,
choose Shape contour. Enter one x,y pair per line in points
from the upper-left corner of the rotated object's bounding box. Include the
clearance in your coordinates. Use 3 to 512 vertices. Left and Right close
the blocked side of the native wrap contour at the edge of the affected
columns, or the page edge if no text frame intersects it. Check overset text and adjacent frames before printing.
The extended contour must also fit the PMD point count and coordinate limits.

For single-frame stories with matching text and geometry, Akshara reads
uniform and mixed explicit leading in tenths of a point, strikethrough, all caps and
small caps. Type → Automatic Leading sets 120% of the type size. Imported
automatic spacing uses the dominant ratio from saved line records when
available. Changing leading in the palette replaces the spacing for the
entire frame. For eligible unchanged stories, Akshara uses saved line breaks
and advances without inserting hard returns. Tab fields can share a baseline.
Akshara uses the saved offsets and adjusts horizontal scale for comparable
field widths. This includes matched single-line labels, centered headings,
and mixed automatic and fixed leading. Compact single-line Anu cells may
use slightly tighter display spacing (up to 0.04 em) to preserve point
size. The original font and tracking records stay intact. Edited text
reflows locally. Linked stories and table cells can still differ. Printed text that
overflows its original frame may be fitted. Check line endings, especially
if the receiving computer substitutes a font.

For a hatched parcel on a route map, select a rectangle and choose
Element → Stroke and Fill → Diagonal hatch. This uses native PageMaker
fill 7. Check other patterns and background art before printing.

On facing pages, click the continuation of a crossing object to edit it on
its owning page. Check both halves after moving it. To shade a recognized
table, select a cell and open Stroke & Fill. The background applies to the
whole table and requires a uniquely identifiable unrotated rectangle or
polygon. Rule endpoints help distinguish the grid from unrelated artwork.

PageMaker sees one outer group. Akshara uses additional saved information
to restore inner groups and wrap-side controls after reopening. Rewriting
the file in another application can discard that information. The native
contour remains editable if the side setting is lost. Keep a copy before editing.

Color Separations
File > Color Separations produces individual grayscale sheets in the print dialog.
Choose an installed Windows CMYK ICC profile appropriate for your printer, or
Basic CMYK for a formula-based proof. RSWOP is selected when available. Choose
individual channels and optionally one exact spot swatch for text and vector art.
Black text uses K only. Pictures use process inks. Select 100% output, print
backgrounds and use a paper size that fits the extra 30 pt on every side for
registration and crop marks. Turn marks off for trim-size sheets. These are
knockout plates. There is no trapping, halftone screening or PDF/X certification.

## Reuse an existing PMD

1. Open the old publication and choose **File → New from Current PMD**. The new tab starts from the current layout, including any unsaved edits. The original stays in its own tab.
2. Use **Ctrl+F** to find text and **Ctrl+H** to replace exact matches. Telugu Unicode search terms and digits can match corresponding Anu glyphs. Older alternate spellings and glyph sequences may need manual editing. Replace All also searches the shared pasteboard. Review the changes and use Ctrl+Z to undo.
3. On Windows, the first save of this working copy requires an unused PMD filename. Later Ctrl+S saves update the copy. Ordinary Ctrl+S in the original tab still updates the original.
4. Close the copy and check it in PageMaker on a computer with the matching fonts. Keep the original archive separate.

### Check a folder offline

Choose **Utilities → Check PMD Folder** and select a trusted folder. Start with a small batch. The check includes subfolders and never writes to the publications. It edits an independent story or moves a drawing or image in memory when available. For other documents it tries a group or frame move. It compares the reopened page sizes, frame counts, text, bounds, rotations and presence of groups, chains and masks. It does not launch Adobe, compare pixels, resolve external graphics or verify every possible edit.

**Reopened** means the indicated probe passed. **Opened only** means there was no suitable test object. Check warnings for possible empty pages, background artwork and linked pictures. The report includes relative filenames. Copy it before closing the dialog to keep it locally.

## Save as PMD
On Windows, Ctrl+S updates the opened PMD. A new document needs a location
on first save. Ctrl+Shift+S chooses another file. A changed file keeps its
previous version alongside it as .pmd.bak. To recover, copy that backup under
a new name ending in .pmd. Save stops if it cannot verify an imported edit.
Close the PMD in other editors before saving. Use Go to beside the page tabs
or Ctrl+G to jump to a page. Scroll the wheel over the tabs to see more pages.
No Adobe installation, additional template, scripts or network access is needed.
Close the file in PageMaker before opening it in Akshara to avoid recovery prompts.

Windows-1252 and Anu text can remain editable. Supported Telugu Unicode
syllables in new text frames convert automatically to AnupamaThin. Reopening uses
legacy text. PageMaker needs the matching fonts on its own computer.
Check spelling, line breaks and fonts before using the file in production.

Save supports basic text, indents, equal-size pages, simple shapes and opaque
rectangular images. Imported text edits are checked against a fresh import.
Use the rotation field in the floating control palette for text boxes.
New, appended and edited text boxes share the same native PMD rotation
writer. Akshara reopens the saved bytes to check the angle and bounds.
PMD coordinates are quantized to 1/20 point and angles to 1/1000 degree.

Independent imported text boxes support combined changes to text, hard
returns, per-paragraph alignment, indents, character styling and rotation
in supported native story layouts. Akshara can extend font and RGB ink
tables while retaining existing indices. Akshara
writes both paragraph alignment and cached line positions. Line lengths
depend on local font metrics and may change after PageMaker recomposes text.

On existing pages, add text, lines, rectangles, ellipses or polygons. Akshara
checks added drawings, text, formatting and placement before writing. Matching
native drawings can reopen with editable handles even between stories.
On single-sided layouts, matching compound table borders and rules can
be selected and recolored. Move dividers without crossing cell text.
Use **View → Select Background Artwork** to reach these objects through
overlapping text. **View → Artwork on This Page** selects individual
drawings by type, position and size, including covered ones. Select the
Text tool to resume normal editing.
On a single-page document a matching isolated pasteboard ellipse can be
moved and rotated. Akshara checks geometry and table text on reload.
For structural changes on a recovered table page, choose **Element → Table →
Convert to Independent Frames (New Copy)**. This creates a separate tab
after checking the converted PMD. Save it under a new name. The source
remains open. Conversion separates the page's recovered cells, rules and
other text in the same story, so they no longer flow as one story.

Select a converted text cell and choose **Select Aligned Row** or
**Select Aligned Column** under **Element → Table**. Check the selected
frames before moving, duplicating or deleting them. Selection matches
position and size, so unrelated aligned text may also match.

For a body row, click a cell and choose **Delete Row and Reflow**
or **Duplicate Row and Reflow**. These commands infer spacing from matching
neighbors, shift the rows below and adjust the enclosing border and rules.
Merged rows can have different column counts. In ruled tables, text cells
with different top insets can be duplicated or deleted as one row when the
upper and lower borders cover the cells and their columns do not overlap. A neighboring vertical span
can grow or shrink with its first or an interior row when its text frame
covers the whole band without overlapping its cells. A continuous rule and
several shorter rules can bound the same row when both cover the affected
cells. When a vertical merge ends on the edited row, Akshara can preserve
its closing border, repeat the partial divider on duplication and remove
a short vertical divider confined to the deleted row. Where merges start and
end in different columns, deleting the intervening row combines the two
partial borders without doubling the shared section. In a short ruled column next to a spanning picture, text shifts
through the existing slots. Duplication there requires a free slot.
Ordinary Delete leaves a gap.

Typing beyond the height of a supported body cell expands the row and
moves the rules and cells below it. A short column can use a free slot
below the cell if the two slots can hold the new text. Check for overlaps
in irregular layouts where Akshara can only expand the text frame.

When there is insufficient room below a supported single-sided table
with a header rule and a total rule, typing or duplication inserts a continuation
page. It repeats the header and moves the last body row and footer.
Surrounding paragraphs stay put. Review any subsequent page references.
An intermediate page with a matching continuation can split again.
**Delete Row and Reflow** can offer to bring a matching continuation
back onto the previous page when it fits. Check the page
numbers before confirming. Unrelated objects can prevent consolidation.
Each confirmation consolidates one pair of pages. Repeat for longer
chains. Unmatched headers, shared spreads, partial rules and overlapping
objects may need manual adjustments.

Duplication copies values. Edit them first. Select the numeric total in
the last row and choose **Element → Table → Calculate Column Total**.
Check the matching pages and amounts before confirming. The command
adds non-negative amounts with up to two decimal places, retains currency
labels and writes an editable figure. Confirming also turns on automatic
updates for edits in that column. To add Telugu wording, select a separate
text frame outside the table and choose **Element → Table → Link Telugu
Amount in Words**. Check the preview before replacing the entire frame.
The wording uses the selected Anu font or AnupamaThin, with rupees and
paise for amounts below ₹100 crore. Leave enough space for longer wording.
Editing the total directly switches it back to manual. Editing the words
directly disconnects that frame. Check any ambiguous amounts before saving.

**Portable totals (0.8.23 and newer)**. Save the PMD after confirming
the links. You can rename it or copy just the PMD to another laptop
running Akshara 0.8.23 or newer. For links saved by 0.8.22, open the
original file at its previous path on the original computer and save it
once in the updated app before transferring it.

The optional AksharaTotals stream stores frame positions and checksums
inside the PMD. Akshara also keeps a local fallback for older documents.
PageMaker displays editable figures and words and does not recalculate
them. After an external save, confirm restoration only if the table still
matches. If another program removes the stream or a changed layout makes
the targets ambiguous, check the figures and recreate the links.
Unconverted table rules remain protected.

Akshara can also edit or delete additional background lines, rectangles,
ellipses, closed polygons, open paths, double borders, hatched rectangles
and empty picture frames when the native records match. Supported RGB
swatches can have custom names. Moving artwork retains the original ink.
The background reader also supports separate left and right page
directories and paths with an implicit closing point.
In mixed artwork, standalone lines, rectangles, ellipses and polygon paths
can be edited when their geometry uniquely matches the page preview,
including rotated outlines with a native rotation record. Independent
outlines can remain editable beside clipped artwork. Masked,
transformed SVG groups and ambiguous matches still require review.
Check the stacking order where recovered objects overlap other artwork.
Unmatched artwork stays in the source PMD and may remain unselectable.
Other artwork stays in the background. Supported empty picture frames
retain their frame markers. An outlined text frame may reopen as separate text and border.
Filled text backgrounds, some placed images on imported pages and some layered
or wrapped drawings may still prevent saving.
Use **Layout → Insert Pages** or **+** to add same-size pages to a supported
single-page-per-spread PMD. New pages inherit the adjoining native page settings.
You can reorder or remove populated pages when their native records can be
separated safely. Deletion does not securely erase old bytes from a PMD.
Facing pages support text and drawing edits, including groups with uniquely
identifiable members on either side. Akshara records inner group membership
against native object IDs. PageMaker may show a single outer group, and
rewriting IDs or discarding the extra records can lose inner membership.
Supported open map paths and double rectangular borders reopen as editable
objects. Table grids stay with their cells. Artwork crossing
the spine may stay in the background. Changing the page count or order of
facing spreads, shared records, nested groups and complex links can block saving.
Keep a copy before switching between editors.
Groups, links and masters can flatten. Advanced effects, arbitrary Unicode,
mixed page sizes and some imported artwork cannot be written. The current
writer limits text frames to 65535 bytes and new PMDs to about 6.7 MiB.
If saving fails, keep the window open while resolving the reported issue.

View > Ruler Units switches between inches, centimeters and points.
Ticks adapt to zoom. The footer shows X and Y from the ruler origin
and the smallest visible division. Snap to Rulers uses that interval.

### Drawing and Telugu input

Drag a shape or picture frame directly over a text frame. The red × on
a selected object deletes it. Use Undo to restore it.

With Anu Apple, type `hk` after the consonant for ర ఒత్తు. For example,
`;shkg` gives పత్రం and `bidhk` gives ముద్ర. Both `bjhke` and `bjehk`
use the same glyphs as dictated మక్రా.
