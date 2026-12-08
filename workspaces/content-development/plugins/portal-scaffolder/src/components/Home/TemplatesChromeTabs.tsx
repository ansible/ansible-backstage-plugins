import { useNavigate } from 'react-router-dom';
import { HeaderTabs } from '@backstage/core-components';

/** Stock scaffolder task list under the host `/create` mount. */
export const STOCK_TASKS_PATH = '/create/tasks';

const TABS = [
  { id: 'templates', label: 'Templates' },
  { id: 'tasks', label: 'Tasks' },
] as const;

/**
 * Hybrid header chrome: Templates | Tasks.
 * Tasks deep-links to stock scaffolder list (full Tasks UX is out of this slice).
 */
export const TemplatesChromeTabs = () => {
  const navigate = useNavigate();

  return (
    <HeaderTabs
      selectedIndex={0}
      onChange={index => {
        if (index === 1) {
          navigate(STOCK_TASKS_PATH);
        }
      }}
      tabs={[...TABS]}
    />
  );
};
