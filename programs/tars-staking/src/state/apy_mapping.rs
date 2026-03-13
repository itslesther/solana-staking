use anchor_lang::prelude::*;

use crate::constants::MAX_APY_MAPPING_SIZE;

/// A period of APY mapping
/// The period is defined by the minimum and maximum number of days
/// The APY is defined in basis points
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, InitSpace)]
pub struct APYPeriod {
    pub min_days: u32,
    pub max_days: Option<u32>,
    pub apy_bps: u32,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, InitSpace, Default)]
pub struct APYMapping {
    #[max_len(MAX_APY_MAPPING_SIZE)]
    pub periods: Vec<APYPeriod>,
}

impl APYMapping {
    /// Get the APY for a specific period
    pub fn get_apy_for_days(&self, days: u32) -> Option<u32> {
        self.periods
            .iter()
            .filter(|period| {
                days >= period.min_days && period.max_days.map_or(true, |max| days <= max)
            })
            .map(|period| period.apy_bps)
            .max()
    }

    /// Add a new period and APY to the mapping
    /// Returns `true` if added successfully, `false` if the period already exists
    pub fn add_period_apy(&mut self, new_period: APYPeriod) -> bool {
        for period in &self.periods {
            if self._periods_overlap(&new_period, period) {
                return false;
            }
        }
        self.periods.push(new_period);
        true
    }

    /// Remove a period and its corresponding APY
    /// Returns `true` if the period was successfully removed, `false` otherwise
    pub fn remove_period_apy(&mut self, min_days: u32) -> bool {
        if let Some(index) = self.periods.iter().position(|p| p.min_days == min_days) {
            self.periods.remove(index);
            return true;
        }
        false
    }

    /// Update the APY for a specific period
    /// Returns `true` if updated successfully, `false` if the period does not exist
    pub fn update_period_apy(&mut self, min_days: u32, updated_period: APYPeriod) -> bool {
        // Buscar el índice del período a actualizar
        if let Some(index) = self.periods.iter().position(|p| p.min_days == min_days) {
            // Crear una copia temporal de los períodos sin el que se va a actualizar
            let mut temp_periods = self.periods.clone();
            temp_periods.remove(index);

            // Verificar que el período actualizado no solape con los demás
            for period in &temp_periods {
                if self._periods_overlap(&updated_period, period) {
                    return false;
                }
            }

            // Aplicar la actualización
            self.periods[index] = updated_period;
            return true;
        }
        false
    }

    /// Internal method to check if two periods overlap
    /// Returns `true` if the periods overlap, `false` otherwise
    fn _periods_overlap(&self, p1: &APYPeriod, p2: &APYPeriod) -> bool {
        let start_overlap =
            p1.min_days >= p2.min_days && p1.min_days <= p2.max_days.unwrap_or(u32::MAX);
        let end_overlap = p1.max_days.map_or(false, |max_days| {
            max_days >= p2.min_days && max_days <= p2.max_days.unwrap_or(u32::MAX)
        });
        start_overlap || end_overlap
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_add_period() {
        let mut apy_mapping = APYMapping { periods: vec![] };
        let new_period = APYPeriod {
            min_days: 30,
            max_days: Some(60),
            apy_bps: 500,
        };
        assert!(apy_mapping.add_period_apy(new_period.clone()));
        assert!(!apy_mapping.add_period_apy(new_period)); // Period already exists
        assert_eq!(apy_mapping.periods.len(), 1);
        assert_eq!(apy_mapping.periods[0].min_days, 30);
        assert_eq!(apy_mapping.periods[0].max_days, Some(60));
        assert_eq!(apy_mapping.periods[0].apy_bps, 500);
    }

    #[test]
    fn test_remove_period() {
        let mut apy_mapping = APYMapping {
            periods: vec![APYPeriod {
                min_days: 30,
                max_days: Some(60),
                apy_bps: 500,
            }],
        };
        assert!(apy_mapping.remove_period_apy(30));
        assert!(!apy_mapping.remove_period_apy(30)); // Period does not exist
        assert_eq!(apy_mapping.periods.len(), 0);
    }

    #[test]
    fn test_update_period() {
        let mut apy_mapping = APYMapping {
            periods: vec![APYPeriod {
                min_days: 30,
                max_days: Some(60),
                apy_bps: 500,
            }],
        };
        let updated_period = APYPeriod {
            min_days: 30,
            max_days: Some(60),
            apy_bps: 600,
        };
        assert!(apy_mapping.update_period_apy(30, updated_period.clone()));
        assert!(!apy_mapping.update_period_apy(60, updated_period)); // Period does not exist
        assert_eq!(apy_mapping.periods[0].apy_bps, 600);
    }

    #[test]
    fn test_get_apy_for_days() {
        let apy_mapping = APYMapping {
            periods: vec![
                APYPeriod {
                    min_days: 30,
                    max_days: Some(60),
                    apy_bps: 500,
                },
                APYPeriod {
                    min_days: 61,
                    max_days: Some(90),
                    apy_bps: 600,
                },
            ],
        };
        assert_eq!(apy_mapping.get_apy_for_days(30), Some(500));
        assert_eq!(apy_mapping.get_apy_for_days(61), Some(600));
    }

    #[test]
    fn test_add_period_apy_overlap() {
        let mut apy_mapping = APYMapping {
            periods: vec![
                APYPeriod {
                    min_days: 30,
                    max_days: Some(60),
                    apy_bps: 500,
                },
                APYPeriod {
                    min_days: 61,
                    max_days: Some(90),
                    apy_bps: 600,
                },
            ],
        };

        // This period overlaps with the first period (30-60 days)
        let overlapping_period = APYPeriod {
            min_days: 45,
            max_days: Some(75),
            apy_bps: 700,
        };

        assert!(!apy_mapping.add_period_apy(overlapping_period)); // Should return false due to overlap
        assert_eq!(apy_mapping.periods.len(), 2); // No new period should be added
    }
}
