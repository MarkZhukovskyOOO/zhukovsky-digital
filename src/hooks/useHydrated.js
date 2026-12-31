import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const prerender = () => false;

// Первое дерево при гидратации должно совпадать с HTML сборки.
// Сохранённые в браузере настройки учитываем со следующего рендера.
export default function useHydrated() {
  return useSyncExternalStore(subscribe, client, prerender);
}
