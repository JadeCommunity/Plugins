/** @module Interface jade:host/settings@0.6.0 **/
/**
 * The value of a setting. The case is the type that the manifest declares.
 */
export type Value = ValueText | ValueNumber | ValueInteger | ValueBoolean;
/**
 * A text, one of the choices when the setting has them.
 */
export interface ValueText {
  tag: 'text',
  val: string,
}
/**
 * A number, within the limits that the manifest declares.
 */
export interface ValueNumber {
  tag: 'number',
  val: number,
}
/**
 * An integer, within the limits that the manifest declares.
 */
export interface ValueInteger {
  tag: 'integer',
  val: bigint,
}
/**
 * True or false.
 */
export interface ValueBoolean {
  tag: 'boolean',
  val: boolean,
}
/**
 * One setting that the plugin declares, with its value.
 */
export interface Setting {
  /**
   * The key of the setting in the manifest.
   */
  key: string,
  /**
   * The value from the configuration file, or the default of the
   * setting when the file has none or has one that is not valid.
   */
  value: Value,
}
