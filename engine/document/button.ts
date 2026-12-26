import { blocks } from '../fotionmark';
import { fotionmarkNode } from './fotionmark-node';

/** Editor node for FotionMark `button`; its content is what it does, in order: blocks to insert and actions. */
export const ButtonBlock = fotionmarkNode(blocks.get('button')!, { content: '(block | buttonaction)+' });
/** The actions, which only exist in a button. */
export const buttonActions = ['add-page', 'edit-page', 'open', 'confirm'].map(name => fotionmarkNode(blocks.get(name)!, { group: 'buttonaction' }));
