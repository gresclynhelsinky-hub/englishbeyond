import React from 'react';
import ReactDOM from 'react-dom/client';
import {createRootRoute, createRouter, RouterProvider} from '@tanstack/react-router';
import App from './App';
import './style.css';
const rootRoute=createRootRoute({component:App});
const router=createRouter({routeTree:rootRoute});
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><RouterProvider router={router}/></React.StrictMode>);
