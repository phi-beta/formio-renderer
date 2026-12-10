/**
 * A titled group in the studio's right column.
 *
 * THE DEFECT THIS FIXES
 *
 * The right column stacked five unrelated things with no hierarchy:
 * the theme catalogue, the theme detail, the page template, the
 * publish panel, the template manager and the live preview. There
 * was one heading over the lot - "Presentation" - and it named one
 * of the five rather than the group.
 *
 * Worse, the outline lied about the structure. "Publish" was an h4
 * nested under "Page template", so the outline claimed publishing was
 * a sub-topic of the page template. And the live preview - the thing
 * that shows you what you are making - was LAST, so you scrolled
 * past 3,190 px of theme catalogue to see it.
 *
 * This component gives each group a real `<section>` with a heading
 * at the level its caller asks for, so the outline describes the
 * column's actual shape.
 */

import type { ReactNode } from 'react';

/** The heading level a group uses. */
export type StudioGroupLevel = 2 | 3 | 4;

export interface StudioGroupProps {
  /** The group's title. */
  title: string;
  /** The heading level. The caller owns it, because the level depends
   *  on where the group sits in the document - and the whole point of
   *  this component is that the level is a decision, not a default. */
  level: StudioGroupLevel;
  /** A short description, for people who cannot see the group. */
  description?: string;
  /** Optional content in the heading row - a count, a disclosure. */
  aside?: ReactNode;
  /** The group's contents. */
  children: ReactNode;
}

/**
 * The group's heading.
 *
 * THE HEADING IS WRITTEN OUT THREE TIMES, ON PURPOSE.
 *
 * The obvious version of this component picks the tag with a
 * variable - `const Heading = \`h${level}\`` - and renders
 * `<Heading>`. It is tidier and it is wrong here.
 *
 * The studio's outline is checked by reading the source, because the
 * outline is a property of the source and a browser test for it would
 * be slow and brittle. A dynamic tag is INVISIBLE to that check: the
 * source says `<Heading>`, and every heading-level assertion in the
 * suite sees no heading at all.
 *
 * A heading that cannot be checked is a heading that will drift. So
 * the three tags are written out and the level picks one of them.
 */
function GroupHeading({
  level,
  title,
}: {
  level: StudioGroupLevel;
  title: string;
}): ReactNode {
  if (level === 3) {
    return <h3 className="fx-studio-group__title">{title}</h3>;
  }
  if (level === 4) {
    return <h4 className="fx-studio-group__title">{title}</h4>;
  }
  return <h2 className="fx-studio-group__title">{title}</h2>;
}

export function StudioGroup({
  title,
  level,
  description,
  aside,
  children,
}: StudioGroupProps): ReactNode {
  return (
    <section className="fx-studio-group" aria-label={description ? undefined : title}>
      <div className="fx-studio-group__head">
        <GroupHeading level={level} title={title} />
        {aside ? <div className="fx-studio-group__aside">{aside}</div> : null}
      </div>
      {description ? <p className="fx-studio-group__description">{description}</p> : null}
      <div className="fx-studio-group__body">{children}</div>
    </section>
  );
}
