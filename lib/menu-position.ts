/**
 * Where a menu fits next to its button: below by default, above when there is not enough
 * room below, and always inside the window. Pure, so it can be tested.
 */
export function placeMenu(button:{top:number;bottom:number;right:number},menu:{width:number;height:number},view:{width:number;height:number},gap=4,margin=8){
 const below=view.height-button.bottom-gap-margin,above=button.top-gap-margin;
 const up=menu.height>below&&above>below;
 let top=up?button.top-gap-menu.height:button.bottom+gap;
 top=Math.max(margin,Math.min(top,view.height-margin-menu.height));
 let left=button.right-menu.width;
 left=Math.max(margin,Math.min(left,view.width-margin-menu.width));
 const maxHeight=Math.max(120,(up?above:below));
 return {top,left,up,maxHeight};
}
