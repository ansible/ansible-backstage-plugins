import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { EETabs } from './TabviewPage';

it('redirects the legacy EE catalog route to Content Management', () => {
  render(
    <MemoryRouter initialEntries={['/self-service/ee/catalog?filter=owned']}>
      <Routes>
        <Route path="/self-service/ee/catalog" element={<EETabs />} />
        <Route
          path="/content/ee/definitions"
          element={<h1>Saved EE definitions</h1>}
        />
      </Routes>
    </MemoryRouter>,
  );

  expect(
    screen.getByRole('heading', { name: 'Saved EE definitions' }),
  ).toBeInTheDocument();
});
