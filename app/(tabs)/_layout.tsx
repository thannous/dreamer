import { withNavigationRail } from '@/apps/dreamer/core/navigation/NavigationRail';
import { TabLayout } from '@/apps/dreamer/core/navigation/TabLayout';

// The tabs group's layout stays here; the tab bar and its navigator live in core/navigation.
export default withNavigationRail(TabLayout, 'tabs');
