import { useIsFocused } from 'expo-router';
import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Dimensions, FlatList, Platform, View, type FlatListProps } from 'react-native';

type Row = { type: string; id: string; symbols?: { id: string }[] };
type Cell = { index: number; top: number; height: number };
type Viewability = Parameters<NonNullable<FlatListProps<unknown>['onViewableItemsChanged']>>[0];
type CellProps = React.ComponentProps<NonNullable<FlatListProps<unknown>['CellRendererComponent']>>;
const viewabilityConfig = { itemVisiblePercentThreshold: 1 };
const holds = (row: Row, id: string | null) => Boolean(row.symbols?.some(symbol => symbol.id === id));

/** A row changes meaning when several symbols share it. Keep the symbol's identity
 * and seek its new row using the actual variable-height cells of the FlatList. */
export function useSymbolListAnchor(rows: Row[], geometry: string, windowWidth: number) {
  const focused = useIsFocused();
  const active = useRef(focused);
  const finish = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref = useRef<FlatList<unknown>>(null);
  const firstSymbol = useRef<string | null>(null);
  const target = useRef<number | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const reportCell = useRef<(cell: Cell, item: unknown) => void>(() => {});
  const webCells = useRef(new Map<unknown, React.ComponentRef<typeof View>>());
  const previous = useRef({ geometry, rows, windowWidth });

  useLayoutEffect(() => {
    if (previous.current.geometry !== geometry) {
      const id = firstSymbol.current;
      const index = id ? rows.findIndex(row => holds(row, id)) : -1;
      target.current = index < 0 ? null : index;
    } else if (previous.current.rows !== rows) {
      target.current = null;
    }
    previous.current = { geometry, rows, windowWidth };
    return () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
      clearTimeout(finish.current);
    };
  }, [geometry, rows, windowWidth]);

  const onViewableItemsChanged = useCallback(({ viewableItems }: Viewability) => {
    // A native layout notification can beat React's resize commit. Those
    // tokens describe reflowed cells using the previous grouping.
    if (!active.current || target.current !== null || !viewableItems.length
      || Dimensions.get('window').width !== previous.current.windowWidth) return;
    // Keep the search and filters in view when the header has not scrolled away.
    const top = viewableItems.find(token => (token.item as Row).type === 'item');
    if (viewableItems[0].index === 0 || !top) {
      firstSymbol.current = null;
      return;
    }
    const row = top.item as Row;
    // Keep a compact anchor that now sits further right, until its row leaves the top.
    if (!holds(row, firstSymbol.current)) firstSymbol.current = row.id;
  }, []);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    // A scroll and resize can arrive in the same frame, before FlatList's
    // viewability callback. Read the still-mounted, previous-width rows.
    function captureBeforeResize() {
      if (!active.current || target.current !== null || window.innerWidth === windowWidth) return;
      // Native types describe a numeric handle. React Native Web returns a DOM element.
      const scrollView: unknown = ref.current?.getScrollableNode();
      if (!(scrollView instanceof HTMLElement)) return;
      const viewport = scrollView.getBoundingClientRect();
      for (const [index, row] of rows.entries()) {
        const bounds = webCells.current.get(row)?.getBoundingClientRect();
        if (!bounds || bounds.bottom <= viewport.top + 1 || bounds.top >= viewport.bottom) continue;
        if (index === 0) {
          firstSymbol.current = null;
          return;
        }
        if (row.type === 'item') {
          if (!holds(row, firstSymbol.current)) firstSymbol.current = row.id;
          return;
        }
      }
    }
    window.addEventListener('resize', captureBeforeResize, true);
    return () => window.removeEventListener('resize', captureBeforeResize, true);
  }, [rows, windowWidth]);

  const cells = useMemo(() => {
    // Mounted cells report offsets in scroll-content coordinates, including the header.
    const measured = new Map<number, Cell>();
    function restore() {
      frame.current = undefined;
      const index = target.current;
      if (!active.current || index === null || !measured.size
        || previous.current.geometry !== geometry || previous.current.rows !== rows) return;
      const exact = measured.get(index);
      if (exact) {
        ref.current?.scrollToOffset({ offset: exact.top, animated: false });
        // Variable-height rows above the anchor can deliver a later measurement
        // in the same resize. Hold the identity until those layouts settle.
        clearTimeout(finish.current);
        finish.current = setTimeout(() => { target.current = null; }, 250);
        return;
      }
      // A distant cell is virtualized. Seek from its nearest measured neighbour
      // until the desired cell mounts and reports the exact offset.
      const cells = [...measured.values()];
      const nearest = cells.reduce((a, b) => Math.abs(a.index - index) < Math.abs(b.index - index) ? a : b);
      const average = cells.reduce((total, cell) => total + cell.height, 0) / cells.length;
      ref.current?.scrollToOffset({ offset: Math.max(0, nearest.top + (index - nearest.index) * average), animated: false });
    }
    function measure(cell: Cell, item: unknown) {
      if (rows[cell.index] !== item || cell.height <= 0) return;
      measured.set(cell.index, cell);
      if (target.current !== null && frame.current === undefined) frame.current = requestAnimationFrame(restore);
    }
    return { measure, restore };
  }, [geometry, rows]);

  // Keep the cell component itself mounted on width-only changes. Its links
  // retain keyboard focus and the header's search field keeps its selection.
  const CellRendererComponent = useMemo(() => function DictionaryCell({
    children, index, item, onLayout, onFocusCapture, style,
  }: CellProps) {
    const trackWebCell = useCallback((node: React.ComponentRef<typeof View> | null) => {
      if (node) webCells.current.set(item, node);
      else webCells.current.delete(item);
    }, [item]);
    return <View ref={Platform.OS === 'web' ? trackWebCell : undefined} style={style} onFocusCapture={onFocusCapture} onLayout={event => {
      onLayout?.(event);
      const { y, height } = event.nativeEvent.layout;
      reportCell.current({ index, top: y, height }, item);
    }}>{children}</View>;
  }, []);

  useLayoutEffect(() => {
    active.current = focused;
    reportCell.current = cells.measure;
    if (focused && target.current !== null) cells.restore();
  }, [focused, cells]);

  return {
    ref, CellRendererComponent, onViewableItemsChanged, viewabilityConfig,
    keyExtractor: (row: unknown) => (row as Row).id,
    onScrollBeginDrag: () => { target.current = null; },
  };
}
