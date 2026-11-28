/**
 * The judges' extra quality checklist, by id: craft beyond the basics that
 * earns a bonus on the score. Mirrors ExtraQuality in server/internal/ai/prompt.go
 */
const EXTRA_QUALITY_NAMES: Record<string, string> = {
  fills_canvas: 'fills the canvas',
  solid_fills: 'solid fills',
  layered_lines: 'layered lines',
  eraser_carving: 'eraser carving',
  fine_details: 'fine details',
  shading: 'shading',
  action_lines: 'action lines',
  full_scene: 'a full scene',
};

/** One item of extra quality a doodle pulled off, and where it shows */
export interface AIExtra {
  /** e.g. 'shading', 'layered_lines' */
  id: string;
  where: string;
}

export const extraQualityName = (id: string) => EXTRA_QUALITY_NAMES[id] ?? id;
