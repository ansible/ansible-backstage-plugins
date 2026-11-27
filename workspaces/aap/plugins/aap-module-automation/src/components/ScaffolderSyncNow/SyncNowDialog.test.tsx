import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { SyncNowDialog } from './SyncNowDialog';

describe('SyncNowDialog', () => {
  it.each([
    { title: undefined, expected: 'Synchronization options' },
    {
      title: 'Collection synchronization options',
      expected: 'Collection synchronization options',
    },
  ])('uses "$expected" as the dialog name', ({ title, expected }) => {
    render(
      <SyncNowDialog
        open
        title={title}
        options={[]}
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: expected })).toBeInTheDocument();
  });

  it('excludes an option that was unchecked before confirmation', () => {
    const onConfirm = jest.fn();
    render(
      <SyncNowDialog
        open
        options={[
          { value: 'jobs', label: 'Job Templates', lastSyncTime: null },
          { value: 'users', label: 'Users', lastSyncTime: null },
        ]}
        onCancel={jest.fn()}
        onConfirm={onConfirm}
      />,
    );

    const jobs = screen.getByRole('checkbox', { name: /job templates/i });
    fireEvent.click(jobs);
    fireEvent.click(screen.getByRole('checkbox', { name: /users/i }));
    fireEvent.click(jobs);
    fireEvent.click(screen.getByRole('button', { name: 'Ok' }));

    expect(onConfirm).toHaveBeenCalledWith(['users']);
  });
});
