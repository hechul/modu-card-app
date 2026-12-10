import { createRoot } from 'react-dom/client';
import { displayName } from '../apps-in-toss.config';

const root = document.getElementById('root');

if (root === null) {
  throw new Error('Missing application root');
}

createRoot(root).render(
  <main>
    <h1>{displayName}</h1>
  </main>,
);
