import { postTypeLabel, postTypeList, resolvePostType } from '../lib/postTypes.ts';
import { useStudio } from '../lib/studio.ts';
import { typeName } from '../lib/utils.ts';

/** The name to show for a post type: its own label, else the name of its format. */
export function useTypeLabel(): (format: string, id?: string | null) => string {
  const { state } = useStudio();
  return (format, id) => {
    const type = resolvePostType(postTypeList(state), format, id ?? null);
    return type ? postTypeLabel(type) : typeName(format);
  };
}
