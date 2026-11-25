export interface PageSize {
  width: number;
  height: number;
}

/** Text placed on a page. x and y are PDF points from the top-left of the page as a reader sees it. */
export interface TextObject {
  id: string;
  type: "text";
  page: number;
  x: number;
  y: number;
  text: string;
  size: number;
  color: string; // #rrggbb
  bold: boolean;
}

/** Everything the editor can place on a page. More kinds (shapes, images) will join this. */
export type EditObject = TextObject;