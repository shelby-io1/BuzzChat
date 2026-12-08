import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[var(--cf-canvas)]">
        <div className="flex w-full max-w-4xl gap-4 px-6">
          <div className="hidden sm:block h-[540px] w-16 animate-pulse rounded-lg bg-[var(--cf-surface)]" />
          <div className="h-[540px] w-80 animate-pulse rounded-lg bg-[var(--cf-surface)]" />
          <div className="hidden md:block h-[540px] flex-1 animate-pulse rounded-lg bg-[var(--cf-surface)]" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
};
