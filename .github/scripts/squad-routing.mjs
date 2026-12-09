const areaOwners = {
  'area:scoring': 'Danny',
  'area:evidence': 'Danny',
  'area:host-compat': 'Danny',
  'area:analysis': 'Danny',
  'area:tokens': 'Danny',
  'area:gepa': 'Danny',
  'area:skill': 'Basher',
  'area:docs': 'Basher',
  'area:site': 'Linus',
  'area:action': 'Virgil',
  'area:release': 'Virgil',
};

export function labelNames(labels) {
  return (labels || []).map(label => typeof label === 'string' ? label : label.name);
}

export function routeArea(labels, members) {
  const areas = labelNames(labels).filter(name => Object.hasOwn(areaOwners, name));
  if (areas.length === 0) return null;

  const owners = [...new Set(areas.map(area => areaOwners[area]))];
  if (owners.length > 1) {
    return { error: `Conflicting area owners for ${areas.join(', ')} — routing to Lead` };
  }
  const member = members.find(m => m.name.toLowerCase() === owners[0].toLowerCase() && m.active);
  if (!member) {
    return { error: `Area owner ${owners[0]} for ${areas.join(', ')} is not active in the roster — routing to Lead` };
  }
  return { member, areas };
}
