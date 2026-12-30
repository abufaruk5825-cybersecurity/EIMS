import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

function Boom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('SECRET_TOKEN_SHOULD_NOT_APPEAR');
  }
  return <div>Recovered view</div>;
}

describe('ErrorBoundary', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('renders children normally when no error is thrown', () => {
    render(
      <ErrorBoundary scope="workspace">
        <div>Healthy view</div>
      </ErrorBoundary>,
    );
    expect(screen.getByText('Healthy view')).toBeInTheDocument();
  });

  it('shows safe fallback UI, does not expose raw error text, and recovers on Try Again', () => {
    let shouldThrow = true;
    const Controlled = () => <Boom shouldThrow={shouldThrow} />;

    render(
      <ErrorBoundary scope="workspace" title="View unavailable" homeHref="/app" homeLabel="Dashboard">
        <Controlled />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('View unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/SECRET_TOKEN_SHOULD_NOT_APPEAR/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/app');

    // Verify safe metadata-only logging (no raw error message or secret)
    const boundaryLog = errorSpy.mock.calls.find((c: unknown[]) => c[0] === 'UI_ERROR_BOUNDARY');
    expect(boundaryLog).toBeDefined();
    expect(boundaryLog?.[1]).toEqual({ scope: 'workspace', errorName: 'Error' });

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });

  it('resets automatically when resetKey changes', () => {
    const { rerender } = render(
      <ErrorBoundary scope="store" resetKey="/shop/a">
        <Boom shouldThrow={true} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();

    rerender(
      <ErrorBoundary scope="store" resetKey="/shop/b">
        <Boom shouldThrow={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });
});
