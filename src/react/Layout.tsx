/**
 * The layout renderer.
 *
 * Renders the LAYOUT components — panel, columns, fieldset, tabs, table,
 * well, content, htmlelement — as a tree. Every layout component is
 * "transparent" for validation: it holds no data, and its children write
 * directly into the submission.
 *
 * The grid is a 12-column CSS grid, matching Form.io's `width`/`offset`
 * convention, so a schema authored in Form.io lays out identically here.
 */

import type { ReactNode } from 'react';
import type { FormNode } from '../core/schema/ir.js';
import { evaluateVisibility } from '../core/conditional/evaluate.js';
import { Field, type FieldProps } from './Field.js';
import type { ValidationIssue } from '../core/validation/validate.js';

/** Props for the layout renderer. */
export interface LayoutProps extends Omit<FieldProps, 'node' | 'errors'> {
  /** The nodes to render. */
  nodes: readonly FormNode[];
  /** The errors, keyed by field key. */
  errors: Readonly<Record<string, ValidationIssue[]>>;
}

/**
 * Renders a list of nodes, dispatching each to the layout or field
 * renderer.
 */
export function Layout({ nodes, data, errors, onChange, onBlur, disabled }: LayoutProps): ReactNode {
  return (
    <>
      {nodes.map((node) => (
        <LayoutNode
          key={node.path}
          node={node}
          data={data}
          errors={errors}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
        />
      ))}
    </>
  );
}

/** Renders one node, dispatching on its type. */
function LayoutNode({
  node,
  data,
  errors,
  onChange,
  onBlur,
  disabled,
}: {
  node: FormNode;
  data: Readonly<Record<string, unknown>>;
  errors: Readonly<Record<string, ValidationIssue[]>>;
  onChange: (key: string, value: unknown) => void;
  onBlur?: ((key: string) => void) | undefined;
  disabled?: boolean | undefined;
}): ReactNode {
  if (!evaluateVisibility(node, data).visible) return null;

  // The error map is keyed by field key; a node's errors are its own slice.
  const nodeErrors = node.key ? (errors[node.key] ?? []) : [];

  switch (node.type) {
    case 'panel':
      return (
        <fieldset className="fx-panel">
          {node.label ? <legend className="fx-panel__title">{node.label}</legend> : null}
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </fieldset>
      );

    case 'columns': {
      const grid = node.columns.map((column) => column.width).reduce((total, width) => total + width, 0) || 12;
      return (
        <div className="fx-columns" style={{ ['--fx-columns' as string]: String(Math.min(12, grid)) }}>
          {node.columns.map((column) => (
            <div
              key={column.path}
              className="fx-column"
              style={{
                ['--fx-span' as string]: String(column.width),
                ['--fx-offset' as string]: String(column.offset),
              }}
            >
              <Layout nodes={column.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
            </div>
          ))}
        </div>
      );
    }

    case 'fieldset':
      return (
        <fieldset className="fx-fieldset">
          {node.label ? <legend className="fx-label">{node.label}</legend> : null}
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </fieldset>
      );

    case 'tabs':
      return (
        <div className="fx-tabs">
          {node.tabs.map((tab, index) => (
            <details key={tab.path} className="fx-tab" open={index === 0}>
              <summary className="fx-tab__summary">{tab.label}</summary>
              <div className="fx-tab__body">
                <Layout nodes={tab.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
              </div>
            </details>
          ))}
        </div>
      );

    case 'table':
      return (
        <table className="fx-table">
          <tbody>
            {node.rows.map((row) => (
              <tr key={row.path}>
                {row.components.map((cell) => (
                  <td key={cell.path} className="fx-table__cell">
                    <Layout nodes={[cell]} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );

    case 'well':
      return (
        <div className="fx-well">
          {node.label ? <p className="fx-well__title">{node.label}</p> : null}
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </div>
      );

    case 'content':
      return (
        <div className="fx-content">
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </div>
      );

    case 'htmlelement':
      // Form.io's htmlelement carries arbitrary markup. Rendering it raw
      // would be an XSS vector for an authored schema, so the content is
      // rendered as TEXT unless the consumer explicitly opts in.
      return (
        <div className="fx-html" data-fx-raw="true">
          {String(node.raw['html'] ?? node.label ?? '')}
        </div>
      );

    case 'container':
      return (
        <div className="fx-container">
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </div>
      );

    case 'nesteddata':
      // A nesting component holds no value of its own. It contributes an
      // object to the submission and its children live inside it, so it
      // renders as a plain group.
      return (
        <div className="fx-nesteddata">
          {node.label ? <p className="fx-nesteddata__title">{node.label}</p> : null}
          <Layout nodes={node.components} data={data} errors={errors} onChange={onChange} onBlur={onBlur} disabled={disabled} />
        </div>
      );

    case 'button':
      // Buttons are rendered by the form surface (as the submit control),
      // not inline in the layout.
      return null;

    default:
      return (
        <Field
          node={node}
          data={data}
          errors={nodeErrors}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
        />
      );
  }
}
