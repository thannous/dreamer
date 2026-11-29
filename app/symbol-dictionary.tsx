import { SymbolDictionaryScreen } from '@/apps/dreamer/features/symbols/SymbolDictionaryScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/symbol-dictionary` is the dictionary's path: the route stays here and the screen lives in its feature.
export default withHeaderScroll(SymbolDictionaryScreen);
