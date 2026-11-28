import React from 'react';
import { CoopPage } from './CoopPage';

// The cooperative dashboard used to embed https://mareac.digima.cloud/coop in an
// iframe: the app inside itself (two sidebars) and a login screen on any other
// domain. It now renders the cooperative dashboard directly.
export const CoopControlPage: React.FC = () => <CoopPage />;
