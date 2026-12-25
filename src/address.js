export const besideFile = (address, name) => address.replace(/[^/?#]*([?#].*)?$/, name);

export const scriptName = (address) => address.match(/([^/?#]*)\.js([?#].*)?$/)?.[1];
