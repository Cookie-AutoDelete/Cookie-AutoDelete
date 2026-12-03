/**
 * Copyright (c) 2017-2025 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */

import {
  isObsoleteSetting,
  OBSOLETE_SETTINGS,
  sanitizeState,
} from '../../src/redux/Migrate';
import { initialState } from '../../src/redux/State';
import { ListType } from '../../src/typings/Enums';

describe('Migrate', () => {
  describe('sanitizeState', () => {
    it('should return an empty state as it is', () => {
      expect(sanitizeState({})).toEqual({});
    });

    it('should drop the obsolete settings and keep the others', () => {
      const settings = {
        ...initialState.settings,
        ...Object.fromEntries(
          OBSOLETE_SETTINGS.map((name) => [name, { name, value: true }]),
        ),
      } as unknown as State['settings'];
      const result = sanitizeState({ settings });
      expect(Object.keys(result.settings ?? {}).sort()).toEqual(
        Object.keys(initialState.settings).sort(),
      );
      expect(result.settings).toEqual(initialState.settings);
    });

    it('should drop cleanLocalStorage from expressions and keep everything else', () => {
      const lists = {
        default: [
          {
            cleanLocalStorage: true,
            cleanSiteData: ['Cache'],
            expression: '*.example.com',
            id: '1',
            listType: ListType.WHITE,
            storeId: 'default',
          },
          {
            expression: 'kept.com',
            id: '2',
            listType: ListType.GREY,
            storeId: 'default',
          },
        ],
      } as unknown as State['lists'];
      const result = sanitizeState({ lists });
      expect(result.lists?.default[0]).toEqual({
        cleanSiteData: ['Cache'],
        expression: '*.example.com',
        id: '1',
        listType: ListType.WHITE,
        storeId: 'default',
      });
      expect(result.lists?.default[1]).toBe(lists.default[1]);
    });

    it('should not change the state it was given', () => {
      const lists = {
        default: [{ cleanLocalStorage: false, expression: 'a', id: '1' }],
      } as unknown as State['lists'];
      sanitizeState({ lists });
      expect(
        (lists.default[0] as { cleanLocalStorage?: boolean }).cleanLocalStorage,
      ).toBe(false);
    });

    it('should keep other parts of the state', () => {
      const raw = { cookieDeletedCounterTotal: 7, cache: { a: 'b' } };
      expect(sanitizeState(raw as Partial<State>)).toEqual(raw);
    });
  });

  describe('isObsoleteSetting', () => {
    it('should recognise obsolete and current settings', () => {
      expect(isObsoleteSetting('localstorageCleanup')).toBe(true);
      expect(isObsoleteSetting('localStorageCleanup')).toBe(false);
    });
  });
});
