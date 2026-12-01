import { callScript, handle, json } from '../../shared/forward.js';

export const onRequestGet = ({ env }) => handle(async () => json(await callScript(env, 'locations')));
