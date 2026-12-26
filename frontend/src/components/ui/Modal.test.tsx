import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

describe('Modal responsive scroll container', () => {
  it('constrains dialog height and makes the body scrollable on mobile viewports', () => {
    render(
      <Modal open title="New Product" onClose={vi.fn()}>
        <button type="submit">Create Product</button>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const closeBtn = screen.getByRole('button', { name: 'Close' });
    expect(closeBtn).toHaveAttribute('type', 'button');
    expect(closeBtn.parentElement).toHaveClass('shrink-0');

    const panel = closeBtn.parentElement!.parentElement!;
    expect(panel).toHaveClass('max-h-[90vh]', 'flex', 'flex-col', 'overflow-hidden');

    const body = screen.getByRole('button', { name: 'Create Product' }).parentElement!;
    expect(body).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
  });
});
