import { render, screen, fireEvent } from '@testing-library/react';
import { STOCK_TASKS_PATH, TemplatesChromeTabs } from './TemplatesChromeTabs';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

describe('TemplatesChromeTabs', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('renders Templates and Tasks tabs with Templates selected', () => {
    render(<TemplatesChromeTabs />);

    expect(screen.getByRole('tab', { name: 'Templates' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Tasks' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('navigates to stock scaffolder tasks when Tasks is clicked', () => {
    render(<TemplatesChromeTabs />);

    fireEvent.click(screen.getByRole('tab', { name: 'Tasks' }));
    expect(mockNavigate).toHaveBeenCalledWith(STOCK_TASKS_PATH);
  });
});
