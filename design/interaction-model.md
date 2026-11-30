# Interaction model

Drawing, editing, navigation, shortcuts, and pointer behavior.

[Design index](README.md) · [Previous: Sketch recognition and snapping](sketch-recognition.md) · [Next: Semantic scene graph](scene-graph.md)

---

## Interaction model

### Interaction principles

- Let users finish a batch of sketching before explicit Send or Refine.
- Keep interpretation, preview, correction, and review inside the same canvas surface.
- Do not introduce command brushes or separate modes for add, delete, replace, or reference.
- Do not assign commit or destructive behavior to common marks such as X, checkmarks, or letters.
- Prefer repair through redrawing, short labels, target references, and object correction over mode switching.

### Drawing

- Drag with Sketch to create a rough shape.
- Release to snap it.
- Draw a small head at the end of the same line stroke to make an arrow.
- Tap/click with Text to create a text object.
- Drag with Text to create a bounded paragraph area.
- Double-click existing text to edit it.

### Editing

- Click selects.
- Drag empty space marquee-selects.
- Drag object moves it.
- Drag handles resizes it.
- Drag arrow endpoints to connect or disconnect them.
- `Delete` or `Backspace` removes selected objects.
- Arrow keys move selection by `1px`.
- `Shift+Arrow` moves selection by `8px`.
- `Escape` cancels current input, exits text editing, then clears selection.

### Agent preview

- `R` requests agent refinement and interpretation when not editing text.
- When a preview is open, affected targets highlight in-place.
- `Enter` applies the preview when the preview is active and text is not being edited.
- `Escape` cancels the preview before applying it.
- Applying is the only action that mutates the working scene.

### Navigation

- `Space+drag` pans.
- Pinch or `Cmd/Ctrl+scroll` zooms.
- `Cmd/Ctrl+0` fits the template to the viewport.
- Fixed template artboard; no infinite canvas in the MVP.

### Shortcuts

| Action | Shortcut |
|---|---|
| Select | `V` |
| Sketch | `S` |
| Text | `T` |
| Erase | `E` |
| Send to agent | `Cmd/Ctrl+Enter` |
| Refine with agent | `R` when not editing text |
| Apply active preview | `Enter` when not editing text |
| Compare previous/current | `C` |
| Undo | `Cmd/Ctrl+Z` |
| Redo | `Cmd/Ctrl+Shift+Z` |
