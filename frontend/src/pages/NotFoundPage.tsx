import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="text-5xl font-bold text-gray-200">404</div>
      <div className="mt-4 text-lg font-semibold text-gray-700">
        Page not found
      </div>
      <div className="mt-2 text-sm text-gray-500">
        The page you are looking for does not exist.
      </div>
      <Link
        to="/app"
        className="mt-6 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}
