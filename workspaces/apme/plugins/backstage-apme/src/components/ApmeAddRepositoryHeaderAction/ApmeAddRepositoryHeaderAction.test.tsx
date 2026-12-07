/*
 * Copyright Red Hat
 */

import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ApmeAddRepositoryHeaderAction } from './ApmeAddRepositoryHeaderAction';

describe('ApmeAddRepositoryHeaderAction', () => {
  it('links to the native repository registration wizard', () => {
    render(
      <MemoryRouter>
        <ApmeAddRepositoryHeaderAction />
      </MemoryRouter>,
    );

    // LinkButton is an <a> with MUI button styles (role=button + href).
    expect(
      screen.getByRole('button', { name: /add repository/i }),
    ).toHaveAttribute(
      'href',
      '/create/templates/default/apme-register-git-repository',
    );
  });
});
