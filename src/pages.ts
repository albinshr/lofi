import { createArtifact } from './scene';
import type { Artifact } from './types';

export interface WireframePage {
  id: string;
  artifact: Artifact;
}

export interface PagesState {
  pages: WireframePage[];
  activePageId: string;
  nextPage: number;
}

export function createPage(pageNumber: number): WireframePage {
  const artifact = createArtifact('design', `Page ${pageNumber}`, false);
  artifact.id = `a${pageNumber}`;
  artifact.title = `Page ${pageNumber}`;
  return { id: `p${pageNumber}`, artifact };
}

export function createPagesState(): PagesState {
  const first = createPage(1);
  return { pages: [first], activePageId: first.id, nextPage: 2 };
}

export function activePage(state: PagesState): WireframePage {
  return state.pages.find((page) => page.id === state.activePageId) ?? state.pages[0];
}

export function addPage(state: PagesState): PagesState {
  const page = createPage(state.nextPage);
  return {
    pages: [...state.pages, page],
    activePageId: page.id,
    nextPage: state.nextPage + 1
  };
}


export function removePage(state: PagesState, pageId: string): PagesState {
  if (state.pages.length <= 1) return state;
  const index = state.pages.findIndex((page) => page.id === pageId);
  if (index < 0) return state;
  const pages = state.pages.filter((page) => page.id !== pageId);
  const activePageId = state.activePageId === pageId
    ? (pages[Math.min(index, pages.length - 1)]?.id ?? pages[0].id)
    : state.activePageId;
  return { ...state, pages, activePageId };
}

export function replaceActiveArtifact(state: PagesState, artifact: Artifact): PagesState {
  return {
    ...state,
    pages: state.pages.map((page) => page.id === state.activePageId ? { ...page, artifact } : page)
  };
}
