# Interaction model

Drawing, editing, navigation, shortcuts, and pointer behavior.

[Design index](README.md) · [Previous: Sketch recognition and snapping](sketch-recognition.md) · [Next: Semantic scene graph](scene-graph.md)

---

## Interaction model

### Interaction principles

- Let users finish a batch of sketching before the host agent interprets or refines the artifact.
- Keep interpretation, preview, correction, and review inside the same canvas surface. Keep agent conversation in the host chat, not in a separate embedded panel.
- Do not introduce command brushes or separate modes for add, delete, replace, or reference.
- Do not assign commit or destructive behavior to common marks such as X, checkmarks, or letters.
- Prefer repair through redrawing, short labels, target references, and object correction over mode switching.

### Drawing

- Drag with Shape to create a rough shape or control.
- Release to snap it.
- On trackpads, enable Click draw: click once to start, move without holding the button, then click again to finish. `Escape` cancels the active stroke.
- Slow mouse/trackpad input receives light adaptive smoothing. Raw strokes remain local debugging data.
- Use Arrow, or draw a small head at the end of the same line stroke with Shape, to make an arrow.
- Draw a straight connector from one screen or independent object to another to make a directional flow arrow; connector dots preview the attachment points before release.
- Connected endpoints keep normalized attachment anchors, so moving or resizing a shape preserves the chosen attachment position on its boundary.

### Text

- Select the text tool or press `T`, then click the board to create text.
- Text commits when the editor loses focus or when the user presses `Cmd/Ctrl+Enter`.
- `Escape` cancels the active text edit.
- Double-click existing text to edit it. Clicking existing text with the text tool also opens it for editing.
- Text remains a semantic scene node; the textarea is temporary editing chrome, not the source of truth.
- Text bounds fit the content as it is typed, wrapping at a default maximum width of `480px`.

### Editing

- Click selects.
- Drag empty space marquee-selects.
- Drag object moves it. Dragging an object that is already part of a multi-selection preserves and moves the whole selection; dragging an unselected object selects only that object first.
- Dragging a screen frame moves the objects contained in that frame.
- Drag handles resizes it. Screen frames keep fixed template dimensions.
- Drag arrow endpoints to connect or disconnect them. Dropping near an object boundary preserves that attachment position as the object moves or resizes.
- `Delete` or `Backspace` removes selected objects.
- Erase removes drawn objects and edges, but never screen frames.
- The small close control next to a screen frame's label removes the frame and contained objects; drawing an X remains ordinary ink.
- Arrow keys move selection by `1px`.
- `Shift+Arrow` moves selection by `8px`.
- `Cmd/Ctrl+C` copies the selected objects and connecting edges as a semantic scene fragment.
- `Cmd/Ctrl+X` cuts the selected objects and copied internal edges.
- `Cmd/Ctrl+V` pastes the fragment with fresh IDs. Visible source content pastes with a cascading offset; offscreen or cross-board content pastes into the current viewport.
- `Cmd/Ctrl+D` duplicates the selected screen frame and its contained objects.
- `Escape` cancels current input, exits text editing, then clears selection.

### Agent preview

- The host agent requests refinement or stages a patch from the normal conversation.
- When a preview is open, affected targets highlight in-place with a solid translucent accent halo.
- Replacement previews describe the incoming artifact's title, template, object counts, and key labels before Apply.
- Replacement previews show incoming node and edge geometry as a noninteractive dotted muted-ink ghost. The ghost uses exact world-space position and scale; it is not recentered or rescaled for presentation.
- `Enter` applies the preview when the preview is active and text is not being edited.
- `Escape` cancels the preview before applying it.
- Applying is the only action that mutates the working scene.

### Infinite drawing surface

The default board is unbounded. There is no fixed artboard edge. Mobile, tablet, and desktop frames are movable placeholder windows inside the board, not limits on where drawing can happen.

### Single board and screen frames

- The artifact is one infinite board. There are no page creation, deletion, or switching controls.
- Mobile, tablet, and desktop controls insert fixed-size placeholder frames near the current viewport center, then fit the camera so the screen arrangement is visible.
- Screen frames are content containers inside the board, not pages.

### Navigation

- Two-finger scroll or mouse wheel pans.
- `Space+drag` also pans.
- Pinch or `Cmd/Ctrl+scroll` zooms multiplicatively around the pointer position; wheel input uses exponential scaling normalized across pixel, line, and page delta modes.
- `Cmd/Ctrl+=` / `Cmd/Ctrl+-` zoom around the viewport center. There are no toolbar zoom buttons; wheel and trackpad zoom cover pointer-centric zooming.
- Zoom out stops at 1% so large boards remain navigable without reaching unusable or numerically unstable scales.
- The toolbar **Fit** control or `Cmd/Ctrl+0` fits existing content to the viewport, subject to the same 1% minimum zoom.
- Applying a wholesale replacement preview also fits the replacement content. Ordinary refinement previews keep the current camera stable.
- The default drawing surface is infinite. The SVG renders the current viewport window into unbounded world coordinates.
- The background grid is a tiled SVG pattern in screen space. Modulo camera phase and power-of-two spacing keep it continuous while panning and zooming without finite line geometry.

### Shortcuts

Tool and autosnap buttons carry a tiny corner letter showing their key, so shortcuts are discoverable without opening documentation. The toolbar **?** button opens a compact shortcut guide.

| Action | Shortcut |
|---|---|
| Select | `V` |
| Shape | `D` |
| Arrow | `A` |
| Erase | `E` |
| Text | `T` |
| Toggle autosnap | `S` |
| Apply active preview | `Enter` when not editing text |
| Zoom in | `Cmd/Ctrl+=` |
| Zoom out | `Cmd/Ctrl+-` |
| Fit content | `Cmd/Ctrl+0` |
| Copy selection | `Cmd/Ctrl+C` |
| Cut selection | `Cmd/Ctrl+X` |
| Paste scene fragment | `Cmd/Ctrl+V` |
| Export `.wf` scene | `Cmd/Ctrl+S` |
| Duplicate selected screen | `Cmd/Ctrl+D` |
| Undo | `Cmd/Ctrl+Z` |
| Redo | `Cmd/Ctrl+Shift+Z` |
