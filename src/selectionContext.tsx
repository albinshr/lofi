import type React from 'react';
import type { SceneNode } from './types';

type CorrectablePrimitive = 'box' | 'ellipse' | 'diamond' | 'parallelogram' | 'document' | 'database' | 'image' | 'path';
type EditableField = 'label' | 'role';

const primitiveOptions: Array<{ id: CorrectablePrimitive; label: string }> = [
  { id: 'box', label: 'Box' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'parallelogram', label: 'Parallelogram' },
  { id: 'document', label: 'Document' },
  { id: 'database', label: 'Database' },
  { id: 'image', label: 'Image' },
  { id: 'path', label: 'Annotation' }
];

interface SelectionContextBarProps {
  node: SceneNode;
  parentLabel: string | null;
  onCorrectPrimitive: (primitive: CorrectablePrimitive) => void;
  onCommitField: (field: EditableField, value: string) => void;
  onCreateIntentNote?: () => void;
  style?: React.CSSProperties;
}

export function SelectionContextBar({ node, parentLabel, onCorrectPrimitive, onCommitField, onCreateIntentNote, style }: SelectionContextBarProps) {
  const correctable = Boolean(node.rawStroke?.length) && primitiveOptions.some((option) => option.id === node.primitive);
  const templateLocked = node.source === 'template';

  function commitOnBlur(event: React.FocusEvent<HTMLInputElement>, field: EditableField): void {
    onCommitField(field, event.currentTarget.value.trim());
  }

  function keyDown(event: React.KeyboardEvent<HTMLInputElement>, field: EditableField): void {
    event.stopPropagation();
    if (event.key === 'Enter') event.currentTarget.blur();
    if (event.key === 'Escape') {
      event.currentTarget.value = field === 'label' ? node.label : node.role;
      event.currentTarget.blur();
    }
  }

  return (
    <section className="selection-context" aria-label="Selection context" style={style} onPointerDown={(event) => event.stopPropagation()}>
      <div className="selection-summary">
        <strong>{primitiveName(node.primitive)}</strong>
        {node.rawStroke?.length && node.confidence < 1 ? <span>{Math.round(node.confidence * 100)}% recognition</span> : null}
      </div>

      <label className="selection-field selection-label">
        <span>Label</span>
        <input
          key={`${node.id}:label`}
          aria-label="Label"
          defaultValue={node.label}
          disabled={templateLocked}
          onBlur={(event) => commitOnBlur(event, 'label')}
          onKeyDown={(event) => keyDown(event, 'label')}
        />
      </label>
      <label className="selection-field selection-role">
        <span>Role</span>
        <input
          key={`${node.id}:role`}
          aria-label="Role"
          defaultValue={node.role}
          disabled={templateLocked}
          onBlur={(event) => commitOnBlur(event, 'role')}
          onKeyDown={(event) => keyDown(event, 'role')}
        />
      </label>
      <span className="selection-meta">{Math.round(node.bounds.width)} × {Math.round(node.bounds.height)}</span>
      {parentLabel ? <span className="selection-meta">Inside {parentLabel}</span> : null}
      {correctable ? (
        <div className="primitive-corrections" role="group" aria-label="Correct as">
          <span>Correct as</span>
          {primitiveOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={node.primitive === option.id ? 'active' : ''}
              aria-label={`Correct as ${option.label.toLowerCase()}`}
              aria-pressed={node.primitive === option.id}
              onClick={() => onCorrectPrimitive(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
      {onCreateIntentNote ? (
        <button type="button" className="selection-note-button" aria-label="Create intent note" title="Create intent note (C)" onClick={onCreateIntentNote}>Note</button>
      ) : null}
    </section>
  );
}

function primitiveName(primitive: SceneNode['primitive']): string {
  if (primitive === 'path') return 'Annotation';
  if (primitive === 'group') return 'Group';
  return primitive.charAt(0).toUpperCase() + primitive.slice(1);
}
