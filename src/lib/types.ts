export type PageRef = Readonly<{
  id: string
  sourceId: string
  sourcePage: number
  rotation: number
}>

type SourceBase = Readonly<{ id: string; name: string; bytes: Uint8Array }>
export type Source =
  | (SourceBase & Readonly<{ kind: 'pdf'; pageCount: number }>)
  | (SourceBase &
      Readonly<{ kind: 'image'; format: 'png' | 'jpeg'; width: number; height: number }>)

export type ImageLayout = 'original' | 'a4' | 'letter'
export const MAX_PAGES = 200
export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_SESSION_BYTES = 60 * 1024 * 1024
