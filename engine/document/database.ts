import { blocks } from '../fotionmark';
import { fotionmarkNode } from './fotionmark-node';

/** Editor node for FotionMark `database-view`; the UI view renders the rows of the database. */
// `databaseview`: a content expression cannot name a node whose name holds a hyphen, only its group.
export const DatabaseView = fotionmarkNode(blocks.get('database-view')!, { group: 'block databaseview' });
/** Views shown as tabs. */
export const DatabaseViews = fotionmarkNode(blocks.get('database-views')!, { content: 'databaseview+' });
