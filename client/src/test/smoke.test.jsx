import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

function SmokeTestButton() {
  const [clicked, setClicked] = useState(false);

  return (
    <button type="button" onClick={() => setClicked(true)}>
      {clicked ? 'Clicked' : 'Click me'}
    </button>
  );
}

it('renders a React component and handles a user interaction', async () => {
  const user = userEvent.setup();
  render(<SmokeTestButton />);

  const button = screen.getByRole('button', { name: 'Click me' });
  expect(button).toBeInTheDocument();

  await user.click(button);
  expect(screen.getByRole('button', { name: 'Clicked' })).toBeInTheDocument();
});
